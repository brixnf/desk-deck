import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataDir } from './data.js';
import { listAudioOutputs, toggleAudioOutput } from './lib/audio-endpoint.js';

const configFile = path.join(dataDir, 'audio-output.local.json');

async function readPair() {
  try {
    return JSON.parse(await readFile(configFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function switchAudioOutput() {
  const pair = await readPair();
  if (pair.length !== 2) throw new Error('Escolha duas saídas de áudio no editor');
  const name = await toggleAudioOutput(...pair);
  return `Saída: ${name}`;
}

export async function audioOutputRoute(req, res) {
  const reply = (status, result) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result));
  };
  try {
    if (req.method === 'GET') return reply(200, { outputs: await listAudioOutputs(), pair: await readPair() });
    if (req.method !== 'PUT') return reply(405, { message: 'Método inválido' });
    if (req.headers.origin !== 'http://' + req.headers.host || req.headers['content-type'] !== 'application/json') {
      return reply(403, { message: 'Use o editor local para salvar as saídas' });
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4096) return reply(413, { message: 'Configuração grande demais' });
      chunks.push(chunk);
    }
    const { pair } = JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
    const outputs = await listAudioOutputs();
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] ||
        !pair.every((id) => outputs.some((output) => output.id === id))) {
      return reply(400, { message: 'Selecione duas saídas diferentes e conectadas' });
    }
    const temporary = configFile + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, JSON.stringify(pair), 'utf8');
      await rename(temporary, configFile);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
    return reply(200, { outputs, pair });
  } catch (error) {
    if (error instanceof SyntaxError && req.method === 'PUT') return reply(400, { message: 'Configuração inválida' });
    return reply(500, { message: 'Não foi possível acessar as saídas de áudio do Windows' });
  }
}
