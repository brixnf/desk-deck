import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { readAppIcon } from './app-icons.js';
import { apiRoutes } from './api.js';
import { hasLocalHost, hasLocalOrigin, hasPanelHost, hasPanelOrigin, isLanRequest, lanPanelAddress } from './local-request.js';
import { isPaired, pairingRoute, pairingShortcutRoute, pairingUsbRoute } from './pairing.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const lanPanelCommands = new Set(['/api/spotify/play', '/api/spotify/open']);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

export function createStaticHandler({ setWifiEnabled } = {}) {
  return async (req, res) => {
    if (!hasPanelHost(req) || (!['GET', 'HEAD'].includes(req.method) && !hasPanelOrigin(req))) {
      res.writeHead(403);
      return res.end();
    }
    let urlPath;
    try {
      urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (urlPath.includes(String.fromCharCode(0))) throw new Error();
    } catch {
      res.writeHead(400);
      return res.end();
    }

    // Rotas de API (ex.: capa do álbum) vêm antes dos arquivos estáticos
    if (urlPath === '/api/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end('{"ready":true}');
    }
    if (urlPath === '/api/pairing') return pairingRoute(req, res);
    if (['/api/pairing/lan-status', '/api/pairing/lan-enable', '/api/pairing/lan-disable'].includes(urlPath)) {
      const reply = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(value));
      };
      if (!hasLocalHost(req) || isLanRequest(req) || !isPaired(req)) return reply(403, {});
      if (urlPath === '/api/pairing/lan-status') {
        return req.method === 'GET' ? reply(200, { active: Boolean(lanPanelAddress()) }) : reply(405, {});
      }
      if (req.method !== 'POST' || !hasLocalOrigin(req)) return reply(403, {});
      if (!setWifiEnabled) return reply(503, {});
      try {
        await setWifiEnabled(urlPath === '/api/pairing/lan-enable');
        return reply(200, { active: Boolean(lanPanelAddress()) });
      } catch (error) {
        return reply(503, { message: error.message });
      }
    }
    if (urlPath === '/api/pairing/lan-qr') {
      const address = lanPanelAddress();
      if (req.method !== 'GET' || isLanRequest(req) || !isPaired(req) || !address) {
        res.writeHead(404, { 'Cache-Control': 'no-store' });
        return res.end();
      }
      try {
        const svg = await QRCode.toString(address + '/conectar', { type: 'svg' });
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
        return res.end(svg);
      } catch {
        res.writeHead(500);
        return res.end();
      }
    }
    if (urlPath === '/conectar' && req.method === 'GET' && isLanRequest(req)) {
      const host = req.headers.host;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Conectar ao Desk Deck</title>
        <style>body{color-scheme:dark;background:#0b0d10;color:#edf2f7;font:1rem system-ui;max-width:25rem;margin:12vh auto;padding:1rem}
        a{display:block;margin:1rem 0;padding:.8rem;border-radius:.5rem;background:#15191f;color:#82d7f7}</style>
        <h1>Conectar ao Desk Deck</h1>
        <a href="intent://${host}/#Intent;scheme=deskdeck;end">Abrir no aplicativo</a>
        <a href="/">Continuar no navegador</a></html>`);
    }
    if (urlPath === '/api/pairing/open') return pairingShortcutRoute(req, res);
    const pairingAction = /^\/api\/pairing\/usb\/(request|status|approve|redeem|deny|cancel)$/.exec(urlPath)?.[1];
    if (pairingAction) return pairingUsbRoute(req, res, pairingAction);
    if (isLanRequest(req) && (['/editor', '/editor.html', '/api/spotify/callback'].includes(urlPath) ||
        (!['GET', 'HEAD'].includes(req.method) && !lanPanelCommands.has(urlPath)))) {
      res.writeHead(403);
      return res.end();
    }
    const appIcon = /^\/app-icons\/([a-z0-9-]+)$/.exec(urlPath);
    if (appIcon && ['GET', 'HEAD'].includes(req.method)) {
      if (!isPaired(req)) { res.writeHead(401); return res.end(); }
      const icon = await readAppIcon(appIcon[1]);
      if (!icon) { res.writeHead(404); return res.end(); }
      const [type, image] = icon;
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : image);
    }
    if (Object.hasOwn(apiRoutes, urlPath)) {
      if (!isPaired(req)) { res.writeHead(401, { 'Cache-Control': 'no-store' }); return res.end(); }
      try { return await apiRoutes[urlPath](req, res); }
      catch {
        if (!res.headersSent) res.writeHead(500);
        return res.end();
      }
    }

    const rel = urlPath === '/' ? '/index.html' : urlPath === '/editor' ? '/editor.html' : urlPath;
    const file = path.normalize(path.join(PUBLIC_DIR, rel));

    // impede acesso a arquivos fora de public/
    const isInside = (root, target) => {
      const relative = path.relative(root, target);
      return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
    };
    if (!isInside(PUBLIC_DIR, file)) { res.writeHead(403); return res.end(); }

    const root = await fs.promises.realpath(PUBLIC_DIR).catch(() => null);
    const target = await fs.promises.realpath(file).catch(() => null);
    if (!root || !target) { res.writeHead(404); return res.end(); }
    if (!isInside(root, target)) { res.writeHead(403); return res.end(); }
    fs.readFile(target, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Não encontrado'); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "frame-ancestors 'self'",
      });
      res.end(data);
    });
  };
}
