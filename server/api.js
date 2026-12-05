import { getArt } from './providers/media.js';
import { layoutRoute } from './layout.js';
import { spotifyRoutes } from './spotify.js';
import { audioOutputRoute } from './audio-output.js';
import { codexLimitsRoute } from './codex-usage.js';
import { usbStatusRoute } from './usb-tunnel.js';
import { weatherCurrentRoute, weatherLocationRoute } from './weather-location.js';
import { discordSettingsRoute } from './discord-settings.js';

// Rotas de API: caminho -> função (req, res)
export const apiRoutes = {
  '/api/layout': layoutRoute,
  '/api/audio-output': audioOutputRoute,
  '/api/codex/limits': codexLimitsRoute,
  '/api/usb-status': usbStatusRoute,
  '/api/weather-location': weatherLocationRoute,
  '/api/weather-current': weatherCurrentRoute,
  '/api/discord-settings': discordSettingsRoute,
  ...spotifyRoutes,
  '/api/media/art': async (req, res) => {
    const version = new URL(req.url, 'http://localhost').searchParams.get('v');
    const art = await getArt(version);
    if (!art) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {
      'Content-Type': art[0] === 0x89 ? 'image/png'
        : art.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
        : art.toString('ascii', 0, 3) === 'GIF' ? 'image/gif'
        : art.toString('ascii', 0, 2) === 'BM' ? 'image/bmp' : 'image/jpeg',
      'Cache-Control': 'no-store',
    });
    res.end(art);
  },
};
