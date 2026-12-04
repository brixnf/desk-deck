import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dataDir } from './data.js';
import { hasLocalOrigin, hasPanelOrigin } from './local-request.js';

let code;
let invitation;
const invitationTime = 120_000;

function openTicketPath(ticket) {
  const hash = createHash('sha256').update(ticket).digest('hex');
  return path.join(dataDir, 'abrir-' + hash + '.ticket');
}

export function createOpenTicket() {
  const ticket = randomBytes(32).toString('hex');
  writeFileSync(openTicketPath(ticket), '', { flag: 'wx' });
  return ticket;
}

export function pairingShortcutRoute(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const ticket = req.headers['x-deskdeck-open'];
  if (req.method !== 'POST' || !hasLocalOrigin(req) || !code ||
      typeof ticket !== 'string' || !/^[0-9a-f]{64}$/.test(ticket)) return json(res, 403, {});
  const file = openTicketPath(ticket);
  try {
    const metadata = lstatSync(file);
    if (!metadata.isFile()) return json(res, 403, {});
    unlinkSync(file);
    if (Date.now() - metadata.mtimeMs >= invitationTime) return json(res, 403, {});
  } catch {
    return json(res, 403, {});
  }
  return authorize(req, res);
}
export function loadPairing() {
  const file = path.join(dataDir, 'pareamento.txt');
  try { writeFileSync(file, randomBytes(24).toString('base64url') + '\n', { flag: 'wx' }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  code = readFileSync(file, 'utf8').trim();
  if (!/^[\w-]{32}$/.test(code)) throw new Error('Código inválido em pareamento.txt.');
  invitation = undefined;
}

function matches(value, expected) {
  return typeof value === 'string' && value.length === expected.length &&
    /^[\w-]+$/.test(value) && timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

function session(host) {
  return createHmac('sha256', code).update(host).digest('base64url');
}

export function isPaired(req) {
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)deskdeck_session=([\w-]+)(?:;|$)/)?.[1];
  return Boolean(code && matches(cookie, session(req.headers.host)));
}

function authorize(req, res) {
  res.writeHead(204, {
    'Set-Cookie': 'deskdeck_session=' + session(req.headers.host) +
      '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000',
  });
  res.end();
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

export function pairingUsbRoute(req, res, action) {
  res.setHeader('Cache-Control', 'no-store');
  const desktop = ['status', 'approve', 'deny'].includes(action);
  if (req.method !== 'POST' || !(desktop ? hasLocalOrigin(req) : hasPanelOrigin(req)) || !code) return json(res, 403, {});
  if (desktop && !isPaired(req)) return json(res, 401, {});
  if (invitation && Date.now() >= invitation.expires) invitation = undefined;
  const proof = req.headers['x-deskdeck-invitation'];
  if (action === 'request') {
    if (typeof proof !== 'string' || !/^[a-f0-9]{48}$/.test(proof)) return json(res, 400, {});
    if (invitation) {
      if (!matches(proof, invitation.claim)) return json(res, 409, {});
      return json(res, 200, { confirmation: invitation.confirmation, expires: invitation.expires });
    }
    invitation = {
      id: randomBytes(24).toString('base64url'),
      claim: proof,
      confirmation: String(randomInt(10_000)).padStart(4, '0'),
      expires: Date.now() + invitationTime,
    };
    return json(res, 201, { confirmation: invitation.confirmation, expires: invitation.expires });
  }
  if (action === 'status') {
    return json(res, 200, invitation ? { id: invitation.id, confirmation: invitation.confirmation,
      approved: Boolean(invitation.approved) } : {});
  }
  if (!invitation) return json(res, 410, {});
  if (desktop && !matches(proof, invitation.id)) return json(res, 404, {});
  if (action === 'deny' || (action === 'cancel' && matches(proof, invitation.claim))) {
    invitation = undefined;
    return json(res, 200, {});
  }
  if (action === 'approve') {
    invitation.approved = true;
    return json(res, 200, {});
  }
  if (action === 'redeem' && matches(proof, invitation.claim)) {
    if (!invitation.approved) return json(res, 202, {});
    invitation = undefined;
    return authorize(req, res);
  }
  return json(res, 403, {});
}

export function pairingRoute(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    res.writeHead(isPaired(req) ? 204 : 401);
  } else if (req.method === 'POST' && hasLocalOrigin(req) &&
      code && matches(req.headers['x-deskdeck-pairing'], code)) {
    return authorize(req, res);
  } else {
    res.writeHead(403);
  }
  res.end();
}
