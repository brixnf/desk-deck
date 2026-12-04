import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataDir } from './data.js';
import { APP_MONITORS, CATALOG, DEFAULT_LAYOUT, GRID_COLUMNS, GRID_ROWS, normalizeButtonAppearance, normalizeButtonBorder, normalizeButtonTheme, supportsAppMonitor, upgradeDefaultMediaPage } from '../public/js/layout.js';
import { spotifyPlaylistsEnabled } from './spotify.js';
import { APPS } from './apps.js';
import { keyCodes } from './lib/keys.js';

function validateCustom(custom) {
  const { label, kind, target } = custom ?? {};
  if (typeof label !== 'string' || !label.trim() || label.length > 32 ||
      typeof target !== 'string' || target.length > 500) throw new Error('Preencha o nome e o destino do atalho.');
  if (kind === 'site') {
    let url;
    try { url = new URL(target); } catch {}
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use um endereço http:// ou https://.');
    return { label: label.trim(), kind, target: url.href };
  }
  if (kind === 'keys') keyCodes(target.split('+').map(key => key.trim()));
  else if (kind === 'app') {
    if (!Object.hasOwn(APPS, target)) throw new Error('Escolha o identificador de um app do catálogo.');
  } else if (kind !== 'folder' || !/^[a-z]:\\[^"'\r\n]*$/i.test(target)) {
    throw new Error('Informe o caminho absoluto de uma pasta local.');
  }
  return { label: label.trim(), kind, target };
}

const testWidget = JSON.stringify(['button', null, null, 'ping', null]);
const micWidget = JSON.stringify(['button', null, null, 'microphone-mute', null]);
const defaultShortcuts = DEFAULT_LAYOUT.find(({ id }) => id === 'acoes').widgets;
const [mic, mute, volumeDown, volumeUp, switchOutput, ...utilities] = defaultShortcuts;
const priorShortcutDefaults = [
  [mic, volumeDown, volumeUp, mute, ...utilities.slice(0, -1)],
  [mic, mute, volumeDown, volumeUp, ...utilities],
  [mic, mute, volumeDown, volumeUp, ...utilities, switchOutput],
];
const desktopWidget = { key: JSON.stringify(['button', null, null, 'shortcut', { keys: ['WIN', 'D'] }]) };
for (const widgets of [defaultShortcuts, ...priorShortcutDefaults]) {
  priorShortcutDefaults.push(widgets.map((widget) =>
    CATALOG.get(widget.key).widget.action === 'split-windows' ? desktopWidget : widget));
}

function migrateSavedLayout(pages) {
  if (!Array.isArray(pages)) return pages;
  return pages.map((page) => {
    if (!Array.isArray(page?.widgets)) return page;
    const widgets = page.widgets.map((widget) => widget?.key === testWidget ? { ...widget, key: micWidget } : widget);
    const previousDefault = page.id === 'acoes' && page.cols === null && page.gridRows === undefined &&
      priorShortcutDefaults.some((previous) => widgets.length === previous.length && widgets.every((widget, index) =>
        widget?.key === previous[index].key && widget.span === null && !widget.position && !widget.rows && !widget.appearance));
    return upgradeDefaultMediaPage({ ...page, widgets: previousDefault ? defaultShortcuts : widgets });
  });
}

export function validateLayout(pages) {
  if (!Array.isArray(pages) || pages.length < 1 || pages.length > 10) throw new Error('Use entre 1 e 10 abas.');
  const seen = new Set();
  return pages.map((page) => {
    const { id, title, cols, widgets, gridRows } = page ?? {};
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,48}$/.test(id) || seen.has(id)) throw new Error('Identificador de aba inválido.');
    seen.add(id);
    if (typeof title !== 'string' || !title.trim() || title.length > 32) throw new Error('Cada aba precisa de um nome de até 32 caracteres.');
    if (cols !== null && (!Number.isInteger(cols) || cols < 1 || cols > GRID_COLUMNS)) throw new Error('Número de colunas inválido.');
    if (gridRows !== undefined && (!Number.isInteger(gridRows) || gridRows < 1 || gridRows > GRID_ROWS)) {
      throw new Error('Número de linhas inválido.');
    }
    if (!Array.isArray(widgets) || widgets.length > 24) throw new Error('Use até 24 widgets por aba.');
    return {
      id, title: title.trim(), cols,
      ...(gridRows === undefined ? {} : { gridRows }),
      widgets: widgets.map(({ key, span, position, rows, custom, monitor, appearance, logoOnly } = {}) => {
        if (typeof key !== 'string' || !CATALOG.has(key)) throw new Error('Widget fora do catálogo.');
        if (span !== null && (!Number.isInteger(span) || span < 0 || span > GRID_COLUMNS)) throw new Error('Largura inválida.');
        if (rows !== undefined && (!Number.isInteger(rows) || rows < 1 || rows > GRID_ROWS)) {
          throw new Error('Altura inválida na grade.');
        }
        const widget = rows > 1 ? { key, span, rows } : { key, span };
        if (typeof monitor === 'string' && Object.hasOwn(APP_MONITORS, monitor) && supportsAppMonitor(CATALOG.get(key).widget)) widget.monitor = monitor;
        if (logoOnly === true && CATALOG.get(key).widget.logo) widget.logoOnly = true;
        if (custom !== undefined && CATALOG.get(key).widget.action === 'custom-shortcut') widget.custom = validateCustom(custom);
        const style = normalizeButtonAppearance(CATALOG.get(key).widget, appearance);
        if (style) widget.appearance = style;
        if (position === undefined) return widget;
        const { row, column } = position ?? {};
        if (!Number.isInteger(row) || row < 1 || row + (rows ?? 1) - 1 > GRID_ROWS ||
            !Number.isInteger(column) || column < 1 || column > GRID_COLUMNS) throw new Error('Posição inválida na grade.');
        return { ...widget, position: { row, column } };
      }),
    };
  });
}

export function createLayoutStore(file) {
  const listeners = new Set();
  const initial = {
    current: DEFAULT_LAYOUT, previous: null,
    buttonBorder: 'default', previousButtonBorder: 'default', buttonTheme: 'default', previousButtonTheme: 'default',
  };
  let queue = Promise.resolve();
  let state;
  const get = () => state ??= readFile(file, 'utf8').then((content) => {
    const stored = JSON.parse(content);
    return {
      current: validateLayout(migrateSavedLayout(stored.current)),
      previous: stored.previous ? validateLayout(migrateSavedLayout(stored.previous)) : null,
      buttonBorder: normalizeButtonBorder(stored.buttonBorder),
      previousButtonBorder: normalizeButtonBorder(stored.previousButtonBorder),
      buttonTheme: normalizeButtonTheme(stored.buttonTheme),
      previousButtonTheme: normalizeButtonTheme(stored.previousButtonTheme),
    };
  }).catch((error) => {
    if (error.code !== 'ENOENT') console.warn('[layout]', error.message);
    return initial;
  });
  const snapshot = ({ current, previous, buttonBorder, buttonTheme }) => ({
    pages: current,
    buttonBorder,
    buttonTheme,
    canUndo: previous !== null,
    revision: createHash('sha256').update(JSON.stringify(buttonTheme !== 'default'
      ? { pages: current, buttonBorder, buttonTheme }
      : buttonBorder !== 'default' ? { pages: current, buttonBorder } : current)).digest('hex'),
  });
  return {
    async read() { return snapshot(await get()); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    update(input) {
      const task = queue.then(async () => {
        const before = await get();
        if (input?.revision !== snapshot(before).revision) {
          throw Object.assign(new Error('O painel mudou em outra janela. Recarregue o editor antes de salvar.'), { status: 409 });
        }
        let current;
        let buttonBorder = before.buttonBorder;
        let buttonTheme = before.buttonTheme;
        if (input.operation === 'undo') {
          current = before.previous ?? before.current;
          if (before.previous) buttonBorder = before.previousButtonBorder;
          if (before.previous) buttonTheme = before.previousButtonTheme;
        } else if (input.operation === 'default') {
          current = DEFAULT_LAYOUT;
          buttonBorder = 'default';
          buttonTheme = 'default';
        } else if (input.operation === 'save') {
          current = validateLayout(input.pages);
          if (input.buttonBorder !== undefined) buttonBorder = normalizeButtonBorder(input.buttonBorder);
          if (input.buttonTheme !== undefined) buttonTheme = normalizeButtonTheme(input.buttonTheme);
        } else throw new Error('Operação inválida.');
        const next = {
          current, previous: before.current, buttonBorder, previousButtonBorder: before.buttonBorder,
          buttonTheme, previousButtonTheme: before.buttonTheme,
        };
        const after = snapshot(next);
        if (after.revision === input.revision) return snapshot(before);
        const temporary = file + '.' + randomUUID() + '.tmp';
        try {
          await writeFile(temporary, JSON.stringify(next, null, 2));
          await rename(temporary, file);
        } catch {
          throw Object.assign(new Error('Não foi possível gravar o layout no PC.'), { status: 500 });
        } finally {
          await rm(temporary, { force: true }).catch(() => {});
        }
        state = Promise.resolve(next);
        for (const notify of listeners) notify(after.revision);
        return after;
      });
      queue = task.catch(() => {});
      return task;
    },
  };
}

export const layoutStore = createLayoutStore(path.join(dataDir, 'layout.local.json'));

export async function layoutRoute(req, res) {
  const reply = (status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  const host = req.headers.host;
  const layoutReply = (snapshot) => reply(200, { ...snapshot, spotifyPlaylistsEnabled });
  if (req.method === 'GET') return layoutReply(await layoutStore.read());
  if (host !== 'localhost:3000' && host !== '127.0.0.1:3000') return reply(403, { message: 'Use o endereço local do DeskDeck.' });
  if (req.method !== 'POST') return reply(405, { message: 'Método inválido.' });
  if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') {
    return reply(403, { message: 'Abra o editor pelo DeskDeck para salvar.' });
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 96 * 1024) return reply(413, { message: 'O layout excede o tamanho permitido.' });
      chunks.push(chunk);
    }
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (input.operation === 'import-preview') {
      return reply(200, {
        pages: validateLayout(input.pages), buttonBorder: normalizeButtonBorder(input.buttonBorder),
        buttonTheme: normalizeButtonTheme(input.buttonTheme),
      });
    }
    return layoutReply(await layoutStore.update(input));
  } catch (error) {
    return reply(error.status ?? 400, { message: error instanceof SyntaxError ? 'Layout inválido.' : error.message });
  }
}
