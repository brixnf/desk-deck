import { APP_MONITORS, CATALOG, GRID_ROWS, equalAppsGrid, gridColumns, gridOverlaps, gridRowCount, layoutGrid, moveGridWidget, refineGrid, supportsAppMonitor, uniformGrid, widgetAvailable } from './layout.js';
import { shortcutIcon } from './shortcut-icons.js';
import { showAudioOutputSettings } from './audio-output-settings.js';
import { createProfilePage } from './layout-profiles.js';
import { mountSpotifySettings } from './spotify-settings.js?v=6';
import { loadWeatherLocation, saveWeatherLocation, weatherLocationDirty } from './weather-settings.js?v=3';
import { ensurePaired, watchUsbPairing } from './pairing.js?v=4';

await ensurePaired();
loadWeatherLocation();
watchUsbPairing();
const lanPairing = document.getElementById('lan-pairing');
const lanPairingOpen = document.getElementById('lan-pairing-open');
const lanQr = lanPairing.querySelector('img');
lanPairingOpen.addEventListener('click', () => lanPairing.showModal());
lanQr.addEventListener('load', () => { lanPairingOpen.hidden = false; }, { once: true });
lanQr.src = '/api/pairing/lan-qr';

const get = (id) => document.getElementById(id);
void mountSpotifySettings();
const editor = get('editor');
const tabs = get('tabs');
const cards = get('cards');
const theme = get('editor-theme');
theme.value = document.documentElement.dataset.editorTheme ?? 'dark';
theme.addEventListener('change', () => {
  document.documentElement.dataset.editorTheme = theme.value;
  try { localStorage.setItem('deskdeck.editor-theme', theme.value); } catch {}
});
const title = get('title');
const catalogSearch = get('catalog-search');
const catalogList = get('catalog-list');
const catalogStatus = get('catalog-status');
const save = get('save');
const unsavedChanges = get('unsaved-changes');
const saveSettings = get('save-settings');
const settings = get('editor-settings');
get('editor-settings-open').addEventListener('click', () => settings.showModal());
const undo = get('undo');
const reset = get('reset');
const feedback = get('feedback');
const preview = get('preview');
const screen = get('device-screen');
const frame = get('device-preview');
const orientation = get('orientation');
const tabTitle = get('selected-tab-title');
const editMode = get('edit-mode');
const previewMode = get('preview-mode');
const placementGrid = get('placement-grid');
const removeSelectedWidget = get('remove-widget');
const uniformWidgets = get('uniform-widgets');
const addProfile = get('add-profile');
const profileDialog = get('layout-profiles');
let snapshot;
let draft;
let selected;
let dragged;
let busy = false;
let previewUpdate;
let selectedWidget = null;
let widgetDrag;

const tab = () => draft.find((page) => page.id === selected);
const dirty = () => Boolean(draft && snapshot) && JSON.stringify(draft) !== JSON.stringify(snapshot.pages);
const option = (text, value) => new Option(text, value);

function message(text, error = false) {
  feedback.textContent = text;
  feedback.toggleAttribute('data-error', error);
}

function updateToolbar() {
  const layoutDirty = dirty();
  const weatherDirty = weatherLocationDirty();
  const hasChanges = layoutDirty || weatherDirty;
  const cannotSave = busy || (layoutDirty && draft.some((page) => !page.title.trim()));
  unsavedChanges.hidden = !hasChanges;
  save.disabled = cannotSave || !hasChanges;
  saveSettings.disabled = busy || !weatherDirty;
  undo.disabled = busy || !snapshot?.canUndo || layoutDirty;
  reset.disabled = busy || !snapshot;
}

document.addEventListener('weather-location-draft', updateToolbar);

function move(items, from, to) {
  items.splice(to, 0, items.splice(from, 1)[0]);
  render();
}

function draggable(row, handle, list, index) {
  handle.draggable = true;
  handle.addEventListener('dragstart', (event) => {
    dragged = { list, index };
    event.dataTransfer.setData('text/plain', 'deskdeck');
    event.dataTransfer.effectAllowed = 'move';
  });
  row.addEventListener('dragover', (event) => {
    if (dragged?.list !== list || dragged.index === index) return;
    event.preventDefault();
    row.dataset.target = '';
  });
  row.addEventListener('dragleave', () => delete row.dataset.target);
  handle.addEventListener('dragend', () => { dragged = null; });
  handle.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') handle.setPointerCapture(event.pointerId);
  });
  const touchedRow = (event) => document.elementFromPoint(event.clientX, event.clientY)?.closest('#tabs li');
  handle.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch' || !handle.hasPointerCapture(event.pointerId)) return;
    const target = touchedRow(event);
    for (const tabRow of tabs.children) tabRow.toggleAttribute('data-target', tabRow === target && tabRow !== row);
  });
  handle.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch') return;
    const target = [...tabs.children].indexOf(touchedRow(event));
    if (target >= 0 && target !== index) move(list, index, target);
    for (const tabRow of tabs.children) delete tabRow.dataset.target;
  });
  handle.addEventListener('pointercancel', () => {
    for (const tabRow of tabs.children) delete tabRow.dataset.target;
  });
  row.addEventListener('drop', (event) => {
    event.preventDefault();
    if (dragged?.list === list && dragged.index !== index) move(list, dragged.index, index);
    dragged = null;
  });
}

function button(label, description, action, disabled = false) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.setAttribute('aria-label', description);
  element.title = description;
  element.disabled = disabled;
  element.addEventListener('click', action);
  return element;
}

const tabIcons = new Map([
  ['sistema', 'desktop'],
  ['acoes', 'replay'],
  ['midia', 'soundpadFirst'],
  ['baterias', 'batteryLow'],
]);

function renderTabs() {
  tabs.replaceChildren(...draft.map((page, i) => {
    const row = document.createElement('li');
    const choose = button(page.title || 'Sem nome', page.title || 'Sem nome', () => {
      selected = page.id;
      selectedWidget = null;
      render();
    });
    choose.className = 'tab-select ghost';
    const label = document.createElement('span');
    label.textContent = choose.textContent;
    choose.innerHTML = shortcutIcon(tabIcons.get(page.id) ?? 'splitWindows', 'tab-icon');
    choose.append(label);
    if (selected === page.id) choose.setAttribute('aria-current', 'page');
    row.append(choose);
    if (editor.dataset.mode === 'edit') {
      const handle = button('⠿', 'Arrastar ' + (page.title || 'aba') + ' para reordenar', () => {});
      handle.className = 'drag-handle ghost';
      handle.addEventListener('keydown', (event) => {
        const offset = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!offset) return;
        event.preventDefault();
        const target = i + offset;
        if (target >= 0 && target < draft.length) {
          move(draft, i, target);
          tabs.children[target].querySelector('.drag-handle').focus();
        }
      });
      row.append(handle);
      draggable(row, handle, draft, i);
    }
    return row;
  }));
}

const noWidgetSpace = 'Sem espaço para o widget. Remova ou diminua um widget primeiro.';

function largestFreeSlot(occupied, columns, rows) {
  let best;
  for (let height = rows; height >= 1; height--) {
    for (let width = columns; width >= 1; width--) {
      if (best && width * height <= best.width * best.height) break;
      for (let row = 1; row + height - 1 <= rows; row++) {
        for (let column = 1; column + width - 1 <= columns; column++) {
          const candidate = { row, column, width, height };
          if (occupied.some(slot => gridOverlaps(slot, candidate))) continue;
          best = candidate;
          break;
        }
        if (best?.width === width && best.height === height) break;
      }
    }
  }
  return best;
}

function fitNewWidget(page, item, useAvailableSize = false) {
  const { refined, visible } = editableGrid(page);
  const candidate = { ...item };
  delete candidate.position;
  const placements = layoutGrid(useAvailableSize ? visible : { ...visible, widgets: [...visible.widgets, candidate] });
  const requested = useAvailableSize ? undefined : placements.pop();
  const rows = visible.gridRows ?? gridRowCount(visible, placements);
  const slot = useAvailableSize ? largestFreeSlot(placements, gridColumns(visible), rows)
    : requested.row + requested.height - 1 <= rows ? requested : undefined;
  if (!slot) {
    message(noWidgetSpace, true);
    return false;
  }
  enableFineGrid(page, refined);
  if (useAvailableSize) {
    item.span = slot.width;
    if (slot.height > 1) item.rows = slot.height;
    else delete item.rows;
  }
  item.position = { row: slot.row, column: slot.column };
  return true;
}

function placeWidget(item, row, column, size) {
  const page = tab();
  const { refined, visible, items } = editableGrid(page);
  const index = items.indexOf(item);
  if (index < 0) return;
  if (page.id === 'apps') {
    const { cols, gridRows } = visible;
    if (row < 1 || row > gridRows || column < 1 || column > cols) return;
    const target = (row - 1) * cols + column - 1;
    if (target === index) return;
    [items[index], items[target]] = [items[target], items[index]];
    applyAppsOrder(page, items);
    selectedWidget = null;
    render();
    return;
  }
  const positions = layoutGrid(visible);
  const cols = gridColumns(refined);
  if (size) {
    const { width, height } = size;
    const destination = { row, column, width, height };
    const rows = gridRowCount(visible, positions);
    if (column + width - 1 > cols || row + height - 1 > rows ||
        positions.some((slot, i) => i !== index && gridOverlaps(slot, destination))) {
      message(noWidgetSpace, true);
      renderGrid();
      return;
    }
    enableFineGrid(page, refined);
    item.span = width;
    if (height > 1) item.rows = height;
    else delete item.rows;
    item.position = { row, column };
  } else {
    const rows = gridRowCount(visible, positions);
    const moved = rows <= GRID_ROWS ? moveGridWidget(positions, index, row, column, cols, rows) : null;
    if (moved === positions) return;
    if (!moved) {
      message('Não há espaço para mover esse widget dentro da grade. Tente outra posição.', true);
      return;
    }
    applyGridSlots(page, refined, items, rows, moved);
  }
  selectedWidget = item;
  message('');
  render();
}

function editableGrid(page) {
  if (page.id === 'apps') return equalAppsGrid(page, snapshot.spotifyPlaylistsEnabled);
  const refined = refineGrid(page);
  const available = (widget) => widgetAvailable(widget, snapshot.spotifyPlaylistsEnabled);
  return {
    refined,
    visible: { ...refined, widgets: refined.widgets.filter(available) },
    items: page.widgets.filter(available),
  };
}

function appsOrder(page, visible) {
  return [...visible, ...page.widgets.filter((widget) => !visible.includes(widget))];
}

function applyAppsOrder(page, visible) {
  page.cols = null;
  delete page.gridRows;
  page.widgets = appsOrder(page, visible);
  for (const widget of page.widgets) {
    widget.span = null;
    delete widget.rows;
    delete widget.position;
  }
}

function applyGridSlots(page, refined, items, rows, slots) {
  enableFineGrid(page, refined);
  page.cols = refined.cols;
  page.gridRows = rows;
  for (const widget of page.widgets) {
    if (!items.includes(widget)) delete widget.position;
  }
  items.forEach((widget, index) => {
    const { row, column, width, height } = slots[index];
    widget.span = width;
    if (height > 1) widget.rows = height;
    else delete widget.rows;
    widget.position = { row, column };
  });
}

function gridCellAt(event) {
  const first = placementGrid.firstElementChild.getBoundingClientRect();
  const style = getComputedStyle(placementGrid);
  return {
    row: 1 + Math.floor((event.clientY - first.top) / (first.height + parseFloat(style.rowGap))),
    column: 1 + Math.floor((event.clientX - first.left) / (first.width + parseFloat(style.columnGap))),
  };
}

function dropWidget(event) {
  if (!widgetDrag) return;
  event.preventDefault();
  const { item, rowOffset, columnOffset } = widgetDrag;
  const { row, column } = gridCellAt(event);
  widgetDrag = null;
  placeWidget(item, row - rowOffset, column - columnOffset);
}

function enableFineGrid(page, refined = refineGrid(page)) {
  if (page === refined) return;
  page.cols = refined.cols;
  page.gridRows = refined.gridRows;
  page.widgets.forEach((item, index) => {
    const { span, rows, position } = refined.widgets[index];
    item.span = span;
    if (rows > 1) item.rows = rows;
    if (position.row + rows - 1 <= GRID_ROWS) item.position = position;
  });
}

const arrowDirections = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function focusGridWidget(item) {
  const index = editableGrid(tab()).items.indexOf(item);
  placementGrid.querySelectorAll('.grid-widget-select')[index]?.focus({ preventScroll: true });
}

function resizeHandle(tile, item, slot, cols, rows, label) {
  const handle = button('', 'Redimensionar ' + label, () => {});
  handle.className = 'resize-handle';
  handle.title = 'Arraste para redimensionar ou use as setas';
  const maxWidth = cols - slot.column + 1;
  const maxHeight = rows - slot.row + 1;
  let drag;
  const constrain = (width, height) => ({
    width: Math.max(1, Math.min(maxWidth, width)),
    height: Math.max(1, Math.min(maxHeight, height)),
  });
  const commit = (size) => {
    if (slot.width === size.width && slot.height === size.height) return;
    placeWidget(item, slot.row, slot.column, size);
    placementGrid.querySelector('.grid-widget[data-selected] .resize-handle')?.focus({ preventScroll: true });
  };
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    const first = placementGrid.firstElementChild.getBoundingClientRect();
    const style = getComputedStyle(placementGrid);
    drag = {
      x: event.clientX, y: event.clientY,
      cellWidth: first.width + parseFloat(style.columnGap),
      cellHeight: first.height + parseFloat(style.rowGap),
      size: slot,
    };
    tile.dataset.resizing = '';
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag) return;
    drag.size = constrain(
      slot.width + Math.round((event.clientX - drag.x) / drag.cellWidth),
      slot.height + Math.round((event.clientY - drag.y) / drag.cellHeight),
    );
    tile.style.gridArea = `${slot.row} / ${slot.column} / span ${drag.size.height} / span ${drag.size.width}`;
  });
  handle.addEventListener('pointerup', () => {
    if (!drag) return;
    const { size } = drag;
    drag = null;
    delete tile.dataset.resizing;
    commit(size);
  });
  handle.addEventListener('pointercancel', () => {
    if (!drag) return;
    drag = null;
    delete tile.dataset.resizing;
    tile.style.gridArea = `${slot.row} / ${slot.column} / span ${slot.height} / span ${slot.width}`;
  });
  handle.addEventListener('keydown', (event) => {
    const delta = arrowDirections[event.key];
    if (!delta) return;
    event.preventDefault();
    commit(constrain(slot.width + delta[0], slot.height + delta[1]));
  });
  return handle;
}

function renderGrid() {
  if (editor.dataset.mode !== 'edit') return;
  const page = tab();
  removeSelectedWidget.disabled = !page.widgets.includes(selectedWidget);
  const equalSize = page.id === 'apps';
  const { visible, items } = editableGrid(page);
  const cols = gridColumns(visible);
  const slots = layoutGrid(visible);
  const rows = gridRowCount(visible, slots);
  placementGrid.style.setProperty('--grid-cols', cols);
  placementGrid.style.setProperty('--grid-rows', rows);
  const cells = Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols) + 1;
    const column = i % cols + 1;
    const cell = button('', `Linha ${row}, coluna ${column}`, () => {
      if (selectedWidget) placeWidget(selectedWidget, row, column);
    });
    cell.className = 'grid-cell';
    cell.tabIndex = -1;
    cell.style.gridArea = `${row} / ${column}`;
    cell.addEventListener('dragover', (event) => {
      if (!widgetDrag) return;
      event.preventDefault();
      cell.dataset.target = '';
    });
    cell.addEventListener('dragleave', () => delete cell.dataset.target);
    cell.addEventListener('drop', () => delete cell.dataset.target);
    return cell;
  });
  const tiles = slots.map((slot, i) => {
    const { row, column, width, height } = slot;
    const item = items[i];
    const label = item.custom?.label || CATALOG.get(item.key).label;
    const tile = document.createElement('div');
    const selectTile = button('', label + ' na grade', () => {
      if (equalSize && selectedWidget && selectedWidget !== item) {
        placeWidget(selectedWidget, row, column);
        return;
      }
      selectedWidget = item;
      renderGrid();
      renderWidgetList();
      focusGridWidget(item);
    });
    tile.className = 'grid-widget';
    tile.draggable = true;
    tile.style.gridArea = `${row} / ${column} / span ${height} / span ${width}`;
    tile.toggleAttribute('data-selected', selectedWidget === item);
    selectTile.className = 'grid-widget-select';
    selectTile.setAttribute('aria-label', label + ' na grade');
    const name = document.createElement('span');
    name.textContent = label;
    selectTile.append(widgetListIcon(CATALOG.get(item.key).widget), name);
    selectTile.setAttribute('aria-pressed', selectedWidget === item);
    selectTile.addEventListener('keydown', (event) => {
      const delta = arrowDirections[event.key];
      if (!delta || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      placeWidget(item, row + delta[1], column + delta[0]);
      focusGridWidget(item);
    });
    tile.append(selectTile);
    if (!equalSize) tile.append(resizeHandle(tile, item, slot, cols, Math.min(rows, GRID_ROWS), label));
    tile.addEventListener('dragstart', (event) => {
      if (tile.hasAttribute('data-resizing')) {
        event.preventDefault();
        return;
      }
      const start = gridCellAt(event);
      widgetDrag = {
        item,
        rowOffset: Math.max(0, Math.min(height - 1, start.row - row)),
        columnOffset: Math.max(0, Math.min(width - 1, start.column - column)),
      };
      event.dataTransfer.setData('text/plain', 'widget');
      event.dataTransfer.effectAllowed = 'move';
    });
    tile.addEventListener('dragend', () => { widgetDrag = null; });
    tile.addEventListener('dragover', (event) => { if (widgetDrag) event.preventDefault(); });
    return tile;
  });
  placementGrid.replaceChildren(...cells, ...tiles);
}

placementGrid.addEventListener('drop', dropWidget);

function renderPreview() {
  if (editor.dataset.mode !== 'preview') return;
  cancelAnimationFrame(previewUpdate);
  previewUpdate = requestAnimationFrame(() => {
    if (draft) frame.contentWindow?.postMessage({
      type: 'layout-preview', pages: draft, selected, spotifyPlaylistsEnabled: snapshot.spotifyPlaylistsEnabled,
    }, location.origin);
  });
}

function sizePreview() {
  // Resolução de 1080 × 2400 a 420 dpi do Android, aproximada em pixels CSS.
  const [width, height] = orientation.value === 'portrait' ? [411, 914] : [914, 411];
  const available = preview.clientWidth - 10;
  if (available <= 0) return;
  const scale = Math.min(1, available / width, 500 / height);
  screen.style.width = width * scale + 'px';
  screen.style.height = height * scale + 'px';
  frame.style.width = width + 'px';
  frame.style.height = height + 'px';
  frame.style.transform = `scale(${scale})`;
}

function searchText(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function newWidget(key) {
  const { pageId, widget } = CATALOG.get(key);
  if (widget.defaultSize) return { key, ...widget.defaultSize };
  const [size] = refineGrid({ id: pageId, cols: null, widgets: [{ key, span: null }] }).widgets;
  return { key, span: size.span, rows: size.rows };
}

function renderCatalog() {
  const query = searchText(catalogSearch.value.trim());
  const matches = [...CATALOG].filter(([, entry]) =>
    searchText(`${entry.label} ${entry.section} ${entry.description}`).includes(query));
  const full = tab().widgets.length >= 24;
  const count = matches.length === 1 ? '1 widget' : `${matches.length} widgets`;
  catalogStatus.textContent = full ? 'Esta aba já tem 24 widgets.' : matches.length ? count : 'Nenhum widget encontrado.';
  catalogList.replaceChildren(...matches.map(([key, entry]) => {
    const row = document.createElement('li');
    const add = button('', `Adicionar ${entry.label} · ${entry.section}`, () => {
      const page = tab();
      if (page.widgets.length >= 24) return;
      const apps = page.id === 'apps';
      const item = { key, span: null };
      if (apps) applyAppsOrder(page, editableGrid(page).items);
      else if (!fitNewWidget(page, item, true)) {
        catalogStatus.textContent = noWidgetSpace;
        return;
      }
      page.widgets.push(item);
      selectedWidget = apps ? null : item;
      render();
      const next = [...catalogList.querySelectorAll('button')].find((element) => element.dataset.key === key);
      if (next && !next.disabled) next.focus({ preventScroll: true });
      else catalogSearch.focus();
      message(`${entry.label} adicionado à aba ${page.title || 'sem nome'}.`);
    }, full);
    add.className = 'catalog-item';
    add.dataset.key = key;
    const icon = document.createElement('span');
    icon.className = 'catalog-icon';
    icon.setAttribute('aria-hidden', 'true');
    if (entry.widget.logo) {
      const image = document.createElement('img');
      image.src = entry.widget.logo;
      image.alt = '';
      image.loading = 'lazy';
      icon.append(image);
    } else if (entry.widget.shortcutIcon || entry.widget.icon) {
      icon.innerHTML = shortcutIcon(entry.widget.shortcutIcon ?? entry.widget.icon);
    } else {
      icon.textContent = ({ clock: '◷', meter: '▥', network: '↕', codexLimits: '◔', nowplaying: '♪', spotifyPlaylists: '♫', volumeDial: '◉', volumeSlider: '↔' })[entry.widget.type] ?? '□';
    }
    const copy = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'catalog-name';
    name.textContent = entry.label;
    const description = document.createElement('span');
    description.className = 'catalog-description';
    description.textContent = entry.description;
    copy.append(name, description);
    const section = document.createElement('span');
    section.className = 'catalog-section';
    section.textContent = entry.section;
    add.append(icon, copy, section);
    row.append(add);
    return row;
  }));
}

function render() {
  const page = tab();
  syncAudioOutputSettings();
  const equalSize = page.id === 'apps';
  tabTitle.textContent = page.title || 'Sem nome';
  title.value = page.title;
  get('remove-tab').disabled = draft.length <= 1;
  uniformWidgets.disabled = !page.widgets.some((widget) => widgetAvailable(widget, snapshot.spotifyPlaylistsEnabled));
  get('placement-tip').textContent = equalSize
    ? 'Arraste um cartão sobre outro ou use as setas com o cartão em foco para trocar os lugares.'
    : 'Arraste o cartão para mover e puxe o canto para redimensionar. Com o teclado, use as setas no cartão ou no canto em foco.';
  get('add-tab').disabled = draft.length >= 10;
  addProfile.disabled = draft.length >= 10;
  renderTabs();
  renderWidgetList();
  renderPreview();
  renderGrid();
  if (editor.dataset.mode === 'edit') renderCatalog();
  updateToolbar();
}

function widgetListIcon(widget) {
  const icon = document.createElement('span');
  icon.className = 'catalog-icon';
  icon.setAttribute('aria-hidden', 'true');
  if (widget.logo) {
    const image = document.createElement('img');
    image.alt = '';
    image.src = widget.logo;
    icon.append(image);
  } else if (widget.shortcutIcon || widget.icon) {
    icon.innerHTML = shortcutIcon(widget.shortcutIcon ?? widget.icon);
  } else {
    icon.textContent = ({ clock: '◷', meter: '▥', network: '↕', codexLimits: '◔', nowplaying: '♪', volumeDial: '◉', volumeSlider: '↔' })[widget.type] ?? '□';
  }
  return icon;
}

function renderWidgetList() {
  const page = tab();
  const equalSize = page.id === 'apps';
  const cardsInOrder = equalSize ? appsOrder(page, editableGrid(page).items) : page.widgets;
  cards.replaceChildren(...cardsInOrder.map((item) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = item.custom?.label || CATALOG.get(item.key).label;
    const widget = CATALOG.get(item.key).widget;
    const choose = button('', 'Selecionar widget', () => {
      selectedWidget = item;
      renderWidgetList();
      renderGrid();
      cards.querySelector('[aria-pressed="true"]')?.focus();
    });
    choose.className = 'widget-list-select';
    choose.setAttribute('aria-pressed', String(selectedWidget === item));
    choose.setAttribute('aria-label', 'Selecionar ' + name.textContent);
    choose.append(widgetListIcon(widget), name);
    row.append(choose);
    if (selectedWidget !== item) return row;
    const widgetSettings = document.createElement('section');
    widgetSettings.className = 'widget-settings';
    row.append(widgetSettings);
    const settingsTitle = document.createElement('h3');
    settingsTitle.textContent = 'Ajustes de ' + name.textContent;
    const controls = document.createElement('div');
    controls.className = 'widget-settings-controls';
    widgetSettings.append(settingsTitle, controls);
    const target = document.createElement('select');
    target.setAttribute('aria-label', 'Mover ' + name.textContent + ' para outra aba');
    target.append(option('Mover para…', ''));
    for (const other of draft) {
      if (other.id !== selected && other.widgets.length < 24) target.append(option(other.title || 'Sem nome', other.id));
    }
    target.disabled = target.options.length === 1;
    target.addEventListener('change', () => {
      if (!target.value) return;
      const destination = draft.find((other) => other.id === target.value);
      const toApps = destination.id === 'apps';
      const sourceSize = equalSize ? newWidget(item.key) : refineGrid(page).widgets[page.widgets.indexOf(item)];
      const moved = toApps ? { ...item, span: null } : { ...item, ...sourceSize };
      delete moved.position;
      if (toApps) delete moved.rows;
      if (!toApps && !fitNewWidget(destination, moved)) {
        target.value = '';
        return;
      }
      if (equalSize) applyAppsOrder(page, editableGrid(page).items);
      else enableFineGrid(page);
      if (toApps) applyAppsOrder(destination, editableGrid(destination).items);
      page.widgets.splice(page.widgets.indexOf(item), 1);
      destination.widgets.push(moved);
      selectedWidget = null;
      render();
    });
    if (supportsAppMonitor(widget)) {
      const monitor = document.createElement('select');
      monitor.setAttribute('aria-label', 'Monitor de destino de ' + name.textContent);
      monitor.append(option('Padrão do Windows', ''));
      for (const [value, label] of Object.entries(APP_MONITORS)) monitor.append(option(label, value));
      monitor.value = item.monitor ?? '';
      monitor.addEventListener('change', () => {
        if (monitor.value) item.monitor = monitor.value;
        else delete item.monitor;
        updateToolbar();
      });
      controls.append(monitor);
    }
    if (widget.action === 'custom-shortcut') {
      const nameInput = document.createElement('input');
      nameInput.placeholder = 'Nome do atalho';
      nameInput.maxLength = 32;
      nameInput.setAttribute('aria-label', 'Nome do atalho');
      nameInput.value = item.custom?.label ?? '';
      const kind = document.createElement('select');
      kind.setAttribute('aria-label', 'Tipo de atalho');
      for (const [value, label] of [['site','Site'],['folder','Pasta'],['app','App do catálogo'],['keys','Teclas']]) kind.add(new Option(label,value));
      kind.value = item.custom?.kind ?? 'site';
      const destination = document.createElement('input');
      destination.setAttribute('aria-label', 'Destino do atalho');
      destination.maxLength = 500;
      destination.value = item.custom?.target ?? '';
      function update() {
        destination.placeholder = { site:'https://exemplo.com', folder:'C:\\Projetos', app:'ex.: discord', keys:'ex.: CTRL + SHIFT + M' }[kind.value];
        item.custom = { label: nameInput.value, kind: kind.value, target: destination.value };
        name.textContent = nameInput.value || 'Atalho personalizado';
        choose.setAttribute('aria-label', 'Selecionar ' + name.textContent);
        settingsTitle.textContent = 'Ajustes de ' + name.textContent;
        renderGrid();
        updateToolbar();
      }
      destination.placeholder = { site:'https://exemplo.com', folder:'C:\\Projetos', app:'ex.: discord', keys:'ex.: CTRL + SHIFT + M' }[kind.value];
      for (const field of [nameInput, kind, destination]) field.addEventListener('input', update);
      controls.append(nameInput, kind, destination);
    }
    controls.append(target, button('Remover', 'Remover ' + name.textContent, () => removeWidget(item)));
    return row;
  }));
}

function removeWidget(item) {
  const page = tab();
  if (!page.widgets.includes(item)) return;
  if (page.id === 'apps') applyAppsOrder(page, editableGrid(page).items);
  else enableFineGrid(page);
  page.widgets.splice(page.widgets.indexOf(item), 1);
  if (selectedWidget === item) selectedWidget = null;
  render();
}

removeSelectedWidget.addEventListener('click', () => removeWidget(selectedWidget));

function switchMode(mode) {
  const editing = mode === 'edit';
  editor.dataset.mode = mode;
  editMode.setAttribute('aria-pressed', editing);
  previewMode.setAttribute('aria-pressed', !editing);
  get('edit-panel').hidden = !editing;
  get('preview-panel').hidden = editing;
  syncAudioOutputSettings();
  renderTabs();
  if (editing) {
    renderGrid();
    renderCatalog();
  }
  if (!editing) {
    sizePreview();
    renderPreview();
  }
  message(editing ? 'Arraste as abas pela alça para mudar a ordem.' : '');
}

function syncAudioOutputSettings() {
  showAudioOutputSettings(editor.dataset.mode === 'edit' &&
    tab().widgets.some(({ key }) => CATALOG.get(key).widget.action === 'switch-audio-output'));
}

function load(data) {
  snapshot = data;
  draft = structuredClone(data.pages);
  selectedWidget = null;
  if (!tab()) selected = draft[0].id;
  editor.hidden = false;
  render();
}

async function apply(operation, notice) {
  busy = true;
  editor.inert = true;
  settings.inert = true;
  updateToolbar();
  message('Salvando alterações…');
  let layoutSaved = false;
  try {
    if (operation !== 'save-settings' && (operation !== 'save' || dirty())) {
      const response = await fetch('/api/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operation, revision: snapshot.revision, pages: operation === 'save' ? draft : undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      load(data);
      layoutSaved = true;
    }
    if ((operation === 'save' || operation === 'save-settings') && weatherLocationDirty()) {
      try {
        await saveWeatherLocation();
      } catch {
        get('weather-status').textContent = 'Não foi possível salvar a cidade. Tente novamente.';
        throw new Error(layoutSaved ? 'Layout salvo. Não foi possível salvar a cidade. Tente novamente.' : 'Não foi possível salvar a cidade. Tente novamente.');
      }
    }
    message(notice);
  } catch (error) {
    message(error.message || 'Não foi possível aplicar o layout.', true);
  } finally {
    busy = false;
    editor.inert = false;
    settings.inert = false;
    updateToolbar();
  }
}

title.addEventListener('input', () => {
  tab().title = title.value;
  tabTitle.textContent = title.value || 'Sem nome';
  renderTabs();
  renderPreview();
  updateToolbar();
});
editMode.addEventListener('click', () => switchMode('edit'));
previewMode.addEventListener('click', () => switchMode('preview'));
new ResizeObserver(sizePreview).observe(preview);
orientation.addEventListener('change', sizePreview);
frame.addEventListener('load', renderPreview);
catalogSearch.placeholder = `Pesquisar ${CATALOG.size} widgets…`;
catalogSearch.addEventListener('input', renderCatalog);
get('add-tab').addEventListener('click', () => {
  selected = crypto.randomUUID();
  selectedWidget = null;
  draft.push({ id: selected, title: 'Nova aba', cols: null, widgets: [] });
  render();
  title.select();
});
addProfile.addEventListener('click', () => {
  profileDialog.returnValue = '';
  profileDialog.showModal();
});
profileDialog.addEventListener('close', () => {
  const profile = profileDialog.returnValue;
  if (draft.length >= 10 || (profile !== 'jogo' && profile !== 'filme')) return;
  selected = crypto.randomUUID();
  selectedWidget = null;
  const page = createProfilePage(profile, selected);
  draft.push(page);
  render();
  switchMode('preview');
  message(`Aba ${page.title} adicionada à prévia. Salve para aplicar ao painel.`);
});
get('remove-tab').addEventListener('click', () => {
  const i = draft.indexOf(tab());
  draft.splice(i, 1);
  selected = draft[Math.min(i, draft.length - 1)].id;
  selectedWidget = null;
  render();
});
uniformWidgets.addEventListener('click', () => {
  const page = tab();
  const { refined, visible, items } = editableGrid(page);
  if (page.id === 'apps') {
    applyAppsOrder(page, items);
    render();
    message('Apps mantém cartões do mesmo tamanho em toda a grade.');
    return;
  }
  const slots = layoutGrid(visible);
  const rows = Math.min(GRID_ROWS, gridRowCount(visible, slots));
  const uniform = uniformGrid(slots, gridColumns(visible), rows);
  if (!uniform?.length) return;
  applyGridSlots(page, refined, items, rows, uniform);
  render();
  message('Widgets distribuídos por toda a grade. Salve para aplicar ao painel.');
});
save.addEventListener('click', () => apply('save', 'Alterações salvas. Os painéis conectados serão atualizados.'));
saveSettings.addEventListener('click', () => apply('save-settings', 'Cidade salva. Os painéis conectados serão atualizados.'));
get('export-layout').addEventListener('click', () => {
  if (!draft) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify({ pages: draft }, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'deskdeck-layout.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
const layoutFile = get('layout-file');
get('import-layout').addEventListener('click', () => layoutFile.click());
layoutFile.addEventListener('change', async () => {
  const [file] = layoutFile.files;
  layoutFile.value = '';
  if (!file || !snapshot || busy) return;
  try {
    if (file.size > 96 * 1024) throw new Error('Arquivo de layout muito grande.');
    const { pages } = JSON.parse(await file.text());
    const response = await fetch('/api/layout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'import-preview', pages }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message);
    if (dirty() && !confirm('Substituir o rascunho atual pelo layout importado?')) return;
    const base = snapshot;
    load({ ...base, pages: result.pages });
    // O layout original continua sendo a referência até o usuário salvar.
    snapshot = base;
    updateToolbar();
    message('Layout importado no editor. Confira a prévia e salve para aplicar.');
  } catch (error) { message(error.message, true); }
});

async function updateUsbStatus() {
  if (document.hidden) return;
  const output = get('usb-diagnostic');
  try {
    const response = await fetch('/api/usb-status');
    if (!response.ok) throw new Error('Diagnóstico USB indisponível');
    const { state, message } = await response.json();
    output.textContent = message;
    output.dataset.state = state;
  } catch {
    output.textContent = 'Diagnóstico USB indisponível.';
    output.dataset.state = 'unavailable';
  }
}
updateUsbStatus();
setInterval(updateUsbStatus, 5000);
undo.addEventListener('click', () => apply('undo', 'Layout anterior restaurado.'));
reset.addEventListener('click', () => {
  if (dirty() && !confirm('Descartar as alterações desta edição e restaurar o layout padrão?')) return;
  apply('default', 'Layout padrão restaurado.');
});
window.addEventListener('beforeunload', (event) => {
  if (!dirty() && !weatherLocationDirty()) return;
  event.preventDefault();
  event.returnValue = '';
});

try {
  const response = await fetch('/api/layout');
  if (!response.ok) throw new Error();
  load(await response.json());
  message('');
} catch {
  message('O editor precisa do servidor DeskDeck em execução. Reinicie o servidor e recarregue esta página.', true);
}
