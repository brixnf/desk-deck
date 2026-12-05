import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const roaming = process.env.APPDATA || path.join(homedir(), 'AppData', 'Roaming');
const defaultDataDir = path.resolve(roaming, 'DeskDeck');
export const dataDir = path.resolve(process.env.DESKDECK_DATA?.trim() || defaultDataDir);
const configFile = path.join(dataDir, 'config.json');
export const config = {
  adbPath: '',
  spotifyClientId: '',
  discordUserId: '',
  codexPath: '',
  soundpadPath: '',
  androidAutoOpen: false,
};

function isWithin(root, target) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function copyMissing(from, to, description = path.basename(to)) {
  if (path.relative(from, to) === '') return;
  try {
    await copyFile(from, to, constants.COPYFILE_EXCL);
    console.log('[dados] Migrado:', description);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EEXIST') throw error;
  }
}

async function migrateLegacy() {
  const marker = path.join(dataDir, '.migration-v1');
  try {
    await readFile(marker);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  for (const name of ['layout.local.json', 'audio-output.local.json']) {
    await copyMissing(path.join(appDir, name), path.join(dataDir, name));
  }

  const legacyHome = process.env.LOCALAPPDATA || homedir();
  const legacySpotify = path.resolve(legacyHome, 'DeskDeck', 'Spotify');
  const spotify = path.join(dataDir, 'Spotify');
  if (path.relative(legacySpotify, spotify) !== '') {
    const entries = await readdir(legacySpotify, { withFileTypes: true }).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    });
    const tokens = entries.filter((entry) => entry.isFile() && /^[a-f0-9]{32}\.json$/i.test(entry.name));
    if (tokens.length) {
      await mkdir(spotify, { recursive: true });
      for (const { name } of tokens) await copyMissing(path.join(legacySpotify, name), path.join(spotify, name), 'sessão do Spotify');
    }
  }
  await writeFile(marker, '', { flag: 'wx' }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
}

export async function prepareDataDirectory() {
  if (isWithin(appDir, dataDir)) throw new Error('Use uma pasta de dados fora da pasta do programa.');
  await mkdir(dataDir, { recursive: true });
}

export async function loadData() {
  try {
    await writeFile(configFile, JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  let saved;
  try {
    saved = JSON.parse((await readFile(configFile, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error('O config.json contém JSON inválido. Corrija o arquivo e inicie o Desk Deck novamente.');
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('O config.json precisa conter um objeto JSON.');
  }
  for (const key of Object.keys(config)) {
    if (!Object.hasOwn(saved, key)) continue;
    if (typeof saved[key] !== typeof config[key]) throw new Error(`Tipo inválido para a configuração "${key}".`);
    config[key] = typeof saved[key] === 'string' ? saved[key].trim() : saved[key];
  }

  // Pastas personalizadas podem ser usadas como perfis independentes.
  if (path.relative(defaultDataDir, dataDir) === '') await migrateLegacy();
}

let configWrites = Promise.resolve();

function saveConfigValue(key, value) {
  const task = configWrites.then(() => writeConfigValue(key, value));
  configWrites = task.catch(() => {});
  return task;
}

async function writeConfigValue(key, value) {
  const saved = JSON.parse((await readFile(configFile, 'utf8')).replace(/^\uFEFF/, ''));
  const temporary = configFile + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify({ ...saved, [key]: value }, null, 2) + '\n', { flag: 'wx' });
    await rename(temporary, configFile);
  } finally {
    await rm(temporary, { force: true });
  }
  config[key] = value;
}

export const saveSpotifyClientId = (clientId) => saveConfigValue('spotifyClientId', clientId);
export const saveDiscordUserId = (userId) => saveConfigValue('discordUserId', userId);
