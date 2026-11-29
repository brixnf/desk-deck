import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataDir } from './data.js';
import { hasLocalOrigin } from './local-request.js';

const file = path.join(dataDir, 'weather-location.json');
const events = new EventEmitter();
let forecast;

async function readLocation() {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function reply(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

export function onWeatherLocationChange(listener) {
  events.on('change', listener);
  return () => events.off('change', listener);
}

async function fetchForecast(latitude, longitude) {
  const query = new URLSearchParams({ latitude, longitude, current: 'temperature_2m,weather_code' });
  const response = await fetch('https://api.open-meteo.com/v1/forecast?' + query, {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Previsão indisponível.');
  const { current } = await response.json();
  if (!Number.isFinite(current?.temperature_2m) || !Number.isFinite(current?.weather_code)) {
    throw new Error('Previsão incompleta.');
  }
  return { temperature: current.temperature_2m, code: current.weather_code };
}

export async function weatherCurrentRoute(req, res) {
  if (req.method !== 'GET') return reply(res, 405, null);
  const location = await readLocation();
  if (!location) return reply(res, 200, { location: null });
  const { name, latitude, longitude } = location;
  const key = JSON.stringify([latitude, longitude]);
  if (forecast?.key !== key || forecast.expires <= Date.now()) {
    const entry = { key, expires: Infinity };
    entry.result = fetchForecast(latitude, longitude).then((reading) => {
      entry.expires = Date.now() + 15 * 60_000;
      return reading;
    }, () => {
      entry.expires = Date.now() + 60_000;
      return null;
    });
    forecast = entry;
  }
  const reading = await forecast.result;
  return reply(res, 200, { location: name, reading });
}

export async function weatherLocationRoute(req, res) {
  function respond(status, data) {
    return reply(res, status, data);
  }

  if (req.method === 'GET') {
    try { return respond(200, await readLocation()); }
    catch { return respond(500, null); }
  }
  if (req.method !== 'PUT') return respond(405, null);
  if (!hasLocalOrigin(req) || req.headers['content-type'] !== 'application/json') return respond(403, null);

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
    events.emit('change');
    return respond(200, city);
  } catch (error) {
    return respond(error instanceof SyntaxError || error instanceof TypeError ? 400 : 500, null);
  }
}
