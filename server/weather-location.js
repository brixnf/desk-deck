import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataDir } from './data.js';
import { hasLocalOrigin } from './local-request.js';

const file = path.join(dataDir, 'weather-location.json');

export async function weatherLocationRoute(req, res) {
  function respond(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }

  if (req.method === 'GET') {
    try { return respond(200, JSON.parse(await readFile(file, 'utf8'))); }
    catch (error) { return respond(error.code === 'ENOENT' ? 200 : 500, null); }
  }
  if (req.method !== 'PUT') return respond(405, null);
  if (!hasLocalOrigin(req)) return respond(403, null);

  let body = '';
  try {
    req.setEncoding('utf8');
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      body += chunk;
      if (body.length > 1024) return respond(413, null);
    }
    const { name, latitude, longitude } = JSON.parse(body);
    if (typeof name !== 'string' || !name.trim() || name.length > 180 ||
        !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
        !Number.isFinite(longitude) || Math.abs(longitude) > 180) return respond(400, null);
    const city = { name: name.trim(), latitude, longitude };
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(city));
      await rename(temporary, file);
    } finally { await rm(temporary, { force: true }); }
    return respond(200, city);
  } catch (error) {
    return respond(error instanceof SyntaxError || error instanceof TypeError ? 400 : 500, null);
  }
}
