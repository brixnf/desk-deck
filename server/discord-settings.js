import { discordUserId, isDiscordUserId } from './actions/discord-native-soundboard.js';
import { saveDiscordUserId } from './data.js';
import { hasLocalHost, hasLocalOrigin, isLanRequest } from './local-request.js';

export async function discordSettingsRoute(req, res) {
  const reply = (status, payload) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(payload));
  };
  if (!hasLocalHost(req) || isLanRequest(req)) return reply(403, {});
  if (req.method === 'GET') return reply(200, { userId: discordUserId() });
  if (req.method !== 'PUT') return reply(405, {});
  if (!hasLocalOrigin(req) || req.headers['content-type'] !== 'application/json') return reply(403, {});
  let body = '';
  try {
    req.setEncoding('utf8');
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      body += chunk;
      if (body.length > 512) return reply(413, { message: 'ID inválido.' });
    }
    const userId = JSON.parse(body)?.userId;
    if (!isDiscordUserId(userId)) return reply(400, { message: 'Informe seu ID de usuário do Discord.' });
    await saveDiscordUserId(userId);
    return reply(200, { userId });
  } catch (error) {
    if (error instanceof SyntaxError) return reply(400, { message: 'ID inválido.' });
    return reply(500, { message: 'Não foi possível salvar o ID do Discord.' });
  }
}
