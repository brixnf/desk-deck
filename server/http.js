import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRoutes } from './api.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

export function createStaticHandler() {
  return (req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);

    // Rotas de API (ex.: capa do álbum) vêm antes dos arquivos estáticos
    if (Object.hasOwn(apiRoutes, urlPath)) return apiRoutes[urlPath](req, res);

    const rel = urlPath === '/' ? '/index.html' : urlPath === '/editor' ? '/editor.html' : urlPath;
    const file = path.normalize(path.join(PUBLIC_DIR, rel));

    // impede acesso a arquivos fora de public/
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Proibido'); }

    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Não encontrado'); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  };
}
