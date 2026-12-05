import { PAGES } from './pages.js';
import { isCatalogSymbol } from './symbol-catalog.js';

export const CATALOG = new Map();
export const BUTTON_ACCENTS = {
  default: '#ace3ba', amber: '#f4d585', blue: '#9ed8ea', cyan: '#76e4e9', mint: '#75e4c1',
  orange: '#ffb37c', pink: '#f5afda', red: '#ff939b', violet: '#cbb8f2', silver: '#d6dbe4',
};
export const DEFAULT_BUTTON_ICON_SIZE = 34;
export const APP_ORIGINAL_ICON = 'app-original';
export const originalButtonIcon = (widget) => widget?.logo ? APP_ORIGINAL_ICON : widget?.shortcutIcon;
export const normalizeButtonBorder = (value) =>
  ['soft', 'square', 'outline', 'borderless'].includes(value) ? value : 'default';
export const normalizeButtonTheme = (value) =>
  ['graphite', 'aurora', 'papel', 'vidro', 'pixel', 'teclado', 'terminal', 'algodao', 'alto-contraste', 'planta', 'faixa-colorida'].includes(value)
    ? value : 'default';

export function buttonThemeRole(widget) {
  if (widget?.muteSource === 'microphone' || widget?.shortcutIcon === 'microphone') return 'mic';
  if (widget?.action === 'volume' || ['volumeUp', 'volumeDown'].includes(widget?.shortcutIcon)) return 'volume';
  if (widget?.action === 'screenshot' || widget?.shortcutIcon === 'screenshot') return 'capture';
  return 'other';
}

export function buttonAppearanceIcons(widget) {
  if (widget?.type === 'button' && widget.logo) return [[APP_ORIGINAL_ICON, 'Do app']];
  if (widget?.type !== 'button' || !widget.shortcutIcon) return [];
  const original = [widget.shortcutIcon, 'Ícone original'];
  if (widget.action === 'microphone-mute') return [
    original, ['microphoneCompact', 'Microfone compacto'], ['microphoneStudio', 'Microfone de estúdio'], ['microphoneWave', 'Onda de voz'],
  ];
  if (widget.muteSource || widget.action === 'night-light') return [original];
  return [original, ['appearanceBolt', 'Raio'], ['appearanceStar', 'Estrela'], ['appearanceTarget', 'Alvo']];
}

export function normalizeButtonAppearance(widget, value) {
  if (!value || !widget) return;
  const { color, label, iconSize } = value;
  const isLegacyGlyph = typeof value.icon === 'string' && /^(emoji|text):/.test(value.icon);
  const icon = isLegacyGlyph ? originalButtonIcon(widget) : value.icon;
  const allowed = buttonAppearanceIcons(widget).some(([id]) => id === icon) ||
    (supportsCatalogSymbols(widget) && isCatalogSymbol(icon));
  if (!allowed ||
      typeof color !== 'string' || !Object.hasOwn(BUTTON_ACCENTS, color) ||
      !['below', 'aside', 'none'].includes(label) || !Number.isInteger(iconSize) ||
      iconSize < 22 || iconSize > 58 || iconSize % 2 !== 0) return;
  if (icon !== originalButtonIcon(widget) || color !== 'default' || label !== 'below' || iconSize !== DEFAULT_BUTTON_ICON_SIZE) {
    return { icon, color, label, iconSize };
  }
}
export function supportsCatalogSymbols(widget) {
  return widget?.type === 'button' && Boolean(widget.shortcutIcon || widget.logo) &&
    !widget.muteSource && widget.action !== 'night-light' && widget.action !== 'microphone-mute';
}
export const APP_MONITORS = {
  primary: 'Monitor principal',
  secondary: 'Monitor secundário',
  ask: 'Perguntar ao tocar',
};
export const supportsAppMonitor = (widget) => widget.action === 'launch';
const labels = { clock: 'Relógio', network: 'Rede', status: 'Conexão', nowplaying: 'Tocando agora', spotifyPlaylists: 'Minhas playlists (Spotify)', batteries: 'Baterias' };
const descriptions = {
  clock: 'Mostra a hora, a data, a conexão com o PC e o clima.',
  cpu: 'Mostra o uso, a temperatura e o histórico da CPU.',
  gpu: 'Mostra o uso, a temperatura e o histórico da GPU.',
  'ram.percent': 'Mostra a memória usada e o total de RAM.',
  codexLimits: 'Mostra o percentual restante e a renovação dos limites do Codex.',
  network: 'Mostra download, upload e histórico de rede.',
  'latency.ms': 'Mostra o ping até 1.1.1.1 e a perda nos últimos 20 testes.',
  'disk.busy': 'Mostra a atividade total dos discos e as taxas de leitura e gravação.',
  storage: 'Mostra o espaço livre e a capacidade de cada unidade local.',
  'vram.percent': 'Mostra a memória dedicada usada e o total da primeira GPU NVIDIA.',
  nowplaying: 'Mostra a faixa atual, a capa e o progresso quando disponíveis.',
  volumeSlider: 'Na aba Mídia, ajusta a fonte selecionada. Nas demais abas, ajusta o volume do Windows.',
  volumeDial: 'Na aba Mídia, ajusta a fonte selecionada. Nas demais abas, ajusta o volume do Windows.',
  spotifyPlaylists: 'Lista suas playlists quando a integração do Spotify está ativada.',
  'microphone-mute': 'Alterna o mudo do microfone padrão de comunicação do Windows.',
  screenshot: 'Abre a ferramenta de recorte do Windows.',
  desktop: 'Mostra ou restaura a área de trabalho do Windows.',
  splitWindows: 'Organiza duas janelas no monitor escolhido.',
  nightLight: 'Ativa ou desativa a Luz noturna do Windows.',
  audioOutput: 'Alterna entre as duas saídas de áudio escolhidas no editor.',
  batteries: 'Mostra a bateria dos periféricos compatíveis conectados ao PC.',
  replay: 'Envia Alt + F10 para salvar um replay no NVIDIA App.',
  lock: 'Bloqueia a sessão do Windows.',
  shutdown: 'Desliga o computador após confirmação.',
  soundpadFirst: 'Toca o primeiro efeito do Soundpad nos seus fones e na entrada de áudio da call.',
  soundpadStop: 'Interrompe o efeito que o Soundpad está reproduzindo.',
  'discord-soundboard': 'Abre o menu de efeitos sonoros na sobreposição do Discord enquanto você joga.',
  'discord-native-sound': 'Escolhe um som nativo do Discord e toca pelo bot no canal de teste.',
  prev: 'Volta para a faixa anterior.',
  playpause: 'Reproduz ou pausa a mídia atual.',
  next: 'Avança para a próxima faixa.',
  settings: 'Abre as Configurações do Windows.',
};

function describe(widget, label) {
  if (widget.action === 'launch') return descriptions[widget.params.app] ?? `Abre ${label} no PC.`;
  if (widget.action === 'volume' || widget.action === 'media-volume') {
    const { key, steps } = widget.params;
    if (key === 'mute') return 'Alterna o mudo da saída de áudio do Windows.';
    const change = key === 'up' ? 'Aumenta' : 'Diminui';
    return widget.action === 'media-volume'
      ? `${change} o volume da fonte de mídia em 5 pontos percentuais.`
      : `${change} o volume em ${steps ? steps * 2 : 5} pontos percentuais.`;
  }
  return descriptions[widget.action] ??
    descriptions[widget.value ?? widget.shortcutIcon ?? widget.params?.key] ??
    descriptions[widget.type] ?? 'Adiciona este widget à aba.';
}

function registerWidget(page, widget) {
  const key = JSON.stringify([widget.type, widget.source, widget.value, widget.action, widget.params]);
  const label = widget.label ?? labels[widget.type] ?? widget.type;
  CATALOG.set(key, { widget, label, section: page.title, pageId: page.id, description: describe(widget, label) });
  return { key, span: null };
}

export const DEFAULT_LAYOUT = PAGES.map((page) => ({
  id: page.id,
  title: page.title,
  cols: null,
  widgets: page.widgets.map((widget) => registerWidget(page, widget)),
}));

const defaultMedia = DEFAULT_LAYOUT.find(({ id }) => id === 'midia');
const mediaVolumeButtons = ['down', 'up'].map((key) => registerWidget(defaultMedia, {
  type: 'button', label: key === 'down' ? 'Volume −' : 'Volume +',
  icon: key === 'down' ? 'volumeDown' : 'volumeUp', action: 'media-volume',
  params: { key }, hint: 'Volume da mídia', span: 3,
}));
const mediaVolumeDial = registerWidget(defaultMedia, {
  type: 'volumeDial', label: 'Volume giratório', source: 'audio', span: 6, defaultSize: { span: 6, rows: 3 },
});
const previousMediaDefaults = [mediaVolumeButtons, [mediaVolumeDial]].map((volumeWidgets) =>
  defaultMedia.widgets.flatMap((item) =>
    CATALOG.get(item.key).widget.type === 'volumeSlider' ? volumeWidgets : [item]));

export function upgradeDefaultMediaPage(page) {
  if (page.id !== 'midia' || page.cols !== null || page.gridRows !== undefined) return page;
  const isPreviousDefault = previousMediaDefaults.some((widgets) =>
    page.widgets.length === widgets.length && page.widgets.every((item, index) =>
      item?.key === widgets[index].key && item.span === null && !item.position && !item.rows));
  return isPreviousDefault ? { ...page, widgets: defaultMedia.widgets } : page;
}

const soundboard = { id: 'soundboard', title: 'Soundboard' };
const systemSection = { id: 'sistema', title: 'Início' };
for (const widget of [
  { type: 'meter', label: 'Latência e perda de pacotes', value: 'latency.ms', unit: 'ms', dynamicScale: true, detail: 'Perda: {latency.loss}%' },
  { type: 'meter', label: 'Atividade de disco', value: 'disk.busy', detail: '↓ {disk.read} · ↑ {disk.write} MB/s' },
  { type: 'storage', label: 'Espaço livre por unidade' },
  { type: 'meter', label: 'Memória da GPU (VRAM)', value: 'vram.percent', reading: 'vram.usedGB', unit: 'GB', detail: 'de {vram.totalGB} GB' },
]) {
  registerWidget(systemSection, { ...widget, source: 'system', defaultSize: { span: 6, rows: 3 } });
}
registerWidget({ id: 'acoes', title: 'Atalhos' }, { type: 'button', label: 'Atalho personalizado', action: 'custom-shortcut' });
registerWidget({ id: 'acoes', title: 'Atalhos' }, {
  type: 'button', label: 'Desligar PC', action: 'shutdown-pc', shortcutIcon: 'shutdown',
});
registerWidget({ id: 'acoes', title: 'Atalhos' }, {
  type: 'button', label: 'Área de trabalho', action: 'shortcut', params: { keys: ['WIN', 'D'] }, shortcutIcon: 'desktop',
});
registerWidget({ id: 'sistema', title: 'Início' }, { type: 'quickTimer', label: 'Timer rápido', defaultSize: { span: 6, rows: 3 } });
registerWidget(soundboard, { type: 'button', label: 'Soundboard do Discord', action: 'discord-soundboard', shortcutIcon: 'soundpadFirst' });
registerWidget(soundboard, { type: 'button', label: 'Sons do servidor', action: 'discord-native-sound', shortcutIcon: 'soundpadFirst' });
registerWidget({ id: 'acoes', title: 'Atalhos' }, {
  type: 'button', label: 'Mudo', action: 'volume', params: { key: 'mute' }, shortcutIcon: 'mute', muteSource: 'output',
});
registerWidget(soundboard, { type: 'button', label: 'Efeito 1', action: 'soundpad-play-first', shortcutIcon: 'soundpadFirst' });
registerWidget(soundboard, { type: 'button', label: 'Parar efeito', action: 'soundpad-stop', shortcutIcon: 'soundpadStop' });

export function gridColumns(page) {
  return page.cols ?? (page.gridRows ? GRID_COLUMNS : ({ sistema: 3, midia: 6, apps: 4, acoes: 3 })[page.id] ?? 2);
}

export const GRID_ROWS = 32;
export const GRID_COLUMNS = 12;
const SCREEN_ROWS = 6;
const PANEL_ASPECT = 914 / 411;
const defaultPlacements = {
  sistema: [[1, 1, 6, 6], [1, 7, 3, 3], [1, 10, 3, 3], [4, 7, 3, 3], [4, 10, 3, 3]],
  acoes: Array.from({ length: 9 }, (_, index) => [1 + Math.floor(index / 3) * 2, index % 3 + 1, 1, 2]),
  midia: [[1, 1, 6, 6], [1, 7, 2, 3], [1, 9, 2, 3], [1, 11, 2, 3], [4, 7, 6, 3], [7, 1, 12, 1]],
  baterias: [[1, 7, 6, 6], [1, 1, 6, 6]],
};

function defaultGrid(page) {
  const original = DEFAULT_LAYOUT.find((item) => item.id === page.id);
  const positions = defaultPlacements[page.id];
  if (!original || page.cols !== null || !positions || positions.length !== page.widgets.length ||
      JSON.stringify(page.widgets.map(({ appearance, ...widget }) => widget)) !== JSON.stringify(original.widgets)) return null;
  return {
    ...page, cols: page.id === 'acoes' ? 3 : GRID_COLUMNS, gridRows: SCREEN_ROWS,
    widgets: page.widgets.map((widget, index) => {
      const [row, column, span, rows] = positions[index];
      return { ...widget, span, rows, position: { row, column } };
    }),
  };
}

export function gridRowCount(page, slots) {
  return Math.max(page.gridRows ?? SCREEN_ROWS, ...slots.map(({ row, height }) => row + height - 1));
}

export function widgetAvailable(widget, spotifyAvailable) {
  return spotifyAvailable || CATALOG.get(widget.key).widget.type !== 'spotifyPlaylists';
}

export function refineGrid(page) {
  if (page.gridRows && gridColumns(page) === GRID_COLUMNS) return page;
  const preset = !page.gridRows && defaultGrid(page);
  if (preset && preset.cols === GRID_COLUMNS) return preset;
  if (preset) page = preset;
  const slots = layoutGrid(page);
  const columns = gridColumns(page);
  const boundary = (offset) => Math.round(offset * GRID_COLUMNS / columns);
  const down = !page.gridRows && gridRowCount(page, slots) <= GRID_ROWS / 2 ? 2 : 1;
  return {
    ...page,
    cols: GRID_COLUMNS,
    gridRows: page.gridRows ?? Math.min(GRID_ROWS, Math.max(SCREEN_ROWS, ...slots.map(({ row, height }) => (row + height - 1) * down))),
    widgets: page.widgets.map((widget, index) => {
      const { row, column, width, height } = slots[index];
      const left = boundary(column - 1);
      return {
        ...widget,
        span: boundary(column - 1 + width) - left,
        rows: height * down,
        position: { row: (row - 1) * down + 1, column: left + 1 },
      };
    }),
  };
}

export function gridOverlaps(a, b) {
  return a.row < b.row + b.height && b.row < a.row + a.height &&
    a.column < b.column + b.width && b.column < a.column + a.width;
}

export function uniformGrid(slots, cols, rows) {
  if (!slots.length) return [];
  const count = slots.length;
  let best;
  for (let bands = 1; bands <= Math.min(rows, count); bands++) {
    const width = Math.floor(cols / Math.ceil(count / bands));
    if (!width) continue;
    const height = Math.floor(rows / bands);
    const area = width * height;
    const aspect = (width / cols) / (height / rows) * PANEL_ASPECT;
    // Uma faixa muito estreita não vale mais só por ocupar mais células.
    const score = area / Math.sqrt(Math.max(aspect, 1 / aspect));
    if (!best || score > best.score) {
      best = { score, bands };
    }
  }
  if (!best) return null;
  const { bands } = best;
  const order = slots.map((slot, i) => ({ slot, i })).sort((a, b) =>
    a.slot.row - b.slot.row || a.slot.column - b.slot.column);
  const result = [];
  const perBand = Math.floor(count / bands);
  const extra = count % bands;
  let cursor = 0;
  for (let band = 0; band < bands; band++) {
    const bandCount = perBand + Number(band < extra);
    const top = Math.round(band * rows / bands);
    const bottom = Math.round((band + 1) * rows / bands);
    for (let column = 0; column < bandCount; column++) {
      const { i } = order[cursor++];
      const left = Math.round(column * cols / bandCount);
      const right = Math.round((column + 1) * cols / bandCount);
      result[i] = { row: top + 1, column: left + 1, width: right - left, height: bottom - top };
    }
  }
  return result;
}

export function moveGridWidget(slots, index, row, column, cols, rows) {
  const source = slots[index];
  const lastRow = rows - source.height + 1;
  const lastColumn = cols - source.width + 1;
  if (lastRow < 1 || lastColumn < 1) return null;
  const target = {
    row: Math.max(1, Math.min(row, lastRow)),
    column: Math.max(1, Math.min(column, lastColumn)),
  };
  const distance = (a, b) => Math.abs(a.row - b.row) + Math.abs(a.column - b.column);
  const originalDistance = distance(source, target);
  if (originalDistance === 0) return slots;

  const destinations = [];
  for (let y = 1; y <= lastRow; y++) {
    for (let x = 1; x <= lastColumn; x++) {
      const position = { ...source, row: y, column: x };
      if (distance(position, source) && distance(position, target) <= originalDistance) {
        destinations.push(position);
      }
    }
  }
  destinations.sort((a, b) => distance(a, target) - distance(b, target));

  const others = slots.map((slot, i) => ({ slot, i })).filter(({ i }) => i !== index)
    .sort((a, b) => b.slot.width * b.slot.height - a.slot.width * a.slot.height);
  for (const destination of destinations) {
    if (others.every(({ slot }) => !gridOverlaps(slot, destination))) {
      return slots.map((slot, i) => i === index ? destination : slot);
    }

    const shift = Math.sign(destination.column - source.column);
    const bandStart = shift > 0 ? source.column + source.width : destination.column;
    const bandEnd = shift > 0 ? destination.column + source.width : source.column;
    const preferred = slots.map((slot, i) => {
      if (i === index) return destination;
      // A horizontal move slides the crossed cards into the space the dragged card left.
      if (destination.row === source.row && shift && slot.column >= bandStart &&
          slot.column + slot.width <= bandEnd && slot.row >= source.row &&
          slot.row + slot.height <= source.row + source.height) {
        return { ...slot, column: slot.column - shift * source.width };
      }
      return slot;
    });

    for (const keepPositions of [true, false]) {
      const result = [];
      result[index] = destination;
      const occupied = [destination];
      const fits = (slot) => occupied.every((other) => !gridOverlaps(slot, other));
      const put = (i, slot) => { result[i] = slot; occupied.push(slot); };
      if (keepPositions) {
        for (const { i } of others) {
          if (fits(preferred[i])) put(i, preferred[i]);
        }
      }
      for (const { i, slot } of others) {
        if (result[i]) continue;
        let best;
        let bestDistance = Infinity;
        for (let y = 1; y + slot.height - 1 <= rows; y++) {
          for (let x = 1; x + slot.width - 1 <= cols; x++) {
            const candidate = { ...slot, row: y, column: x };
            const offset = distance(candidate, preferred[i]);
            if (offset < bestDistance && fits(candidate)) {
              best = candidate;
              bestDistance = offset;
            }
          }
        }
        if (!best) break;
        put(i, best);
      }
      if (occupied.length === slots.length) return result;
    }
  }
  return null;
}

export function layoutGrid(page) {
  const cols = gridColumns(page);
  const occupied = new Set();
  const placements = page.widgets.map((item) => {
    const widget = CATALOG.get(item.key).widget;
    const width = item.span ?? (widget.wide || ['clock', 'nowplaying'].includes(widget.type) ? 0 : widget.span ?? 1);
    return { width: width === 0 ? cols : Math.min(width, cols), height: item.rows ?? 1 };
  });
  function reserve(placement, row, column) {
    if (column + placement.width - 1 > cols) return false;
    const { width, height } = placement;
    const slots = Array.from({ length: width * height }, (_, n) =>
      (row - 1 + Math.floor(n / width)) * cols + column + n % width);
    if (slots.some((slot) => occupied.has(slot))) return false;
    slots.forEach((slot) => occupied.add(slot));
    Object.assign(placement, { row, column });
    return true;
  }
  page.widgets.forEach(({ position }, index) => {
    if (!position) return;
    const placement = placements[index];
    reserve(placement, position.row, Math.min(position.column, cols - placement.width + 1));
  });
  let next = 0;
  for (const placement of placements) {
    if (placement.row) continue;
    while (!reserve(placement, Math.floor(next / cols) + 1, (next % cols) + 1)) next++;
  }
  return placements;
}

export function equalAppsGrid(page, spotifyAvailable) {
  let items = page.widgets.filter((widget) => widgetAvailable(widget, spotifyAvailable));
  if (page.widgets.some((widget) => widget.position)) {
    const positions = layoutGrid(refineGrid({ ...page, widgets: items }));
    items = items.map((item, index) => ({ item, ...positions[index] }))
      .sort((a, b) => a.row - b.row || a.column - b.column)
      .map(({ item }) => item);
  }

  const count = Math.max(1, items.length);
  let cols = 1;
  let closest = Infinity;
  for (let columns = 1; columns <= count; columns++) {
    if (count % columns) continue;
    const aspect = PANEL_ASPECT * (count / columns) / columns;
    const skew = Math.abs(Math.log(aspect));
    if (skew < closest) {
      closest = skew;
      cols = columns;
    }
  }
  return {
    items,
    visible: {
      ...page, cols, gridRows: count / cols,
      widgets: items.map(({ key, monitor, logoOnly, appearance }) => ({ key, span: 1, monitor, logoOnly, appearance })),
    },
  };
}

export function resolveLayout(layout, spotifyAvailable = false) {
  return layout.map((pageLayout) => {
    const stored = upgradeDefaultMediaPage(pageLayout);
    const preset = !stored.gridRows && defaultGrid(stored);
    const refined = preset || (stored.id === 'apps' ? null : refineGrid(stored));
    const page = refined
      ? { ...refined, widgets: refined.widgets.filter((widget) => widgetAvailable(widget, spotifyAvailable)) }
      : equalAppsGrid(stored, spotifyAvailable).visible;
    const grid = layoutGrid(page);
    const sourceIndexes = stored.widgets.flatMap((widget, index) => widgetAvailable(widget, spotifyAvailable) ? [index] : []);
    const widgets = page.widgets.map((item, index) => ({
      ...CATALOG.get(item.key).widget,
      timerPage: stored.id,
      ...(item.monitor ? { monitor: item.monitor } : {}),
      ...(item.logoOnly === true ? { logoOnly: true } : {}),
      ...(item.appearance ? { appearance: normalizeButtonAppearance(CATALOG.get(item.key).widget, item.appearance) } : {}),
      ...(item.custom ? { label: item.custom.label, params: { pageId: stored.id, index: stored.widgets.findIndex(w => w.key === item.key && JSON.stringify(w.custom) === JSON.stringify(item.custom)) } } : {}),
      position: grid[index],
      editorIndex: stored.id === 'apps' ? index : sourceIndexes[index],
    }));
    const playlistBelow = page.id === 'midia' && widgets.some(({ type, position }) =>
      type === 'spotifyPlaylists' && position.row === SCREEN_ROWS + 1 && position.column === 1 &&
      position.width === page.cols && position.height === 1) &&
      widgets.every(({ type, position }) => type === 'spotifyPlaylists' || position.row + position.height - 1 <= SCREEN_ROWS);
    return {
      ...page, preset: Boolean(preset), playlistBelow, screenRows: gridRowCount(page, grid), widgets,
    };
  });
}
