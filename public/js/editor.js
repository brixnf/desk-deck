import { APP_MONITORS, CATALOG, DEFAULT_BUTTON_ICON_SIZE, GRID_ROWS, equalAppsGrid, gridColumns, gridOverlaps, gridRowCount, layoutGrid, moveGridWidget, normalizeButtonBorder, normalizeButtonTheme, normalizeButtonAppearance, buttonAppearanceIcons, refineGrid, supportsAppMonitor, uniformGrid, widgetAvailable } from './layout.js';
import { shortcutIcon } from './shortcut-icons.js?v=8';
import { SYMBOLS } from './symbol-catalog.js';
import { APP_ORIGINAL_ICON, buttonThemeRole, originalButtonIcon, supportsCatalogSymbols } from './layout.js';
import './audio-output-settings.js?v=2';
import { createProfilePage } from './layout-profiles.js';
import { mountSpotifySettings } from './spotify-settings.js?v=9';
import { loadWeatherLocation, saveWeatherLocation, weatherLocationDirty } from './weather-settings.js?v=4';
import { ensurePaired, watchUsbPairing } from './pairing.js?v=4';

await ensurePaired();
const discordForm = document.getElementById('discord-settings-form');
if (discordForm) {
  const status = document.getElementById('discord-settings-status');
  const userId = discordForm.elements.userId;
  const save = discordForm.querySelector('button');
  async function syncDiscordId(value) {
    save.disabled = userId.disabled = true;
    status.textContent = value ? 'Salvando ID…' : 'Carregando ID…';
    try {
      const response = await fetch('/api/discord-settings', value ? {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: value }),
      } : undefined);
      if (response.status === 404) throw new Error('Reinicie o Desk Deck para usar esta configuração.');
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Não foi possível consultar o ID do Discord.');
      userId.value = result.userId;
      status.textContent = value ? 'ID salvo.' : '';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      save.disabled = userId.disabled = false;
    }
  }
  discordForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void syncDiscordId(userId.value.trim());
  });
  void syncDiscordId();
}
loadWeatherLocation();
watchUsbPairing();
const lanPairing = document.getElementById('lan-pairing');
const lanQr = lanPairing.querySelector('img');
const lanStatus = document.getElementById('lan-pairing-status');
const lanHelp = document.getElementById('lan-pairing-help');
const lanToggle = document.getElementById('lan-toggle');
const lanSteps = lanPairing.querySelector('.pairing-steps');
let lanActive;
let checkingLan = false;

function updateLanControls() {
  lanToggle.textContent = lanActive ? 'Desativar Wi-Fi' : 'Ativar Wi-Fi';
  lanToggle.disabled = checkingLan || lanActive === undefined;
}

function showLanState(active) {
  lanActive = active;
  lanHelp.hidden = active;
  lanSteps.hidden = lanQr.hidden = true;
  if (!active) {
    lanQr.removeAttribute('src');
    lanStatus.textContent = 'Wi-Fi desativado. O celular pode conectar por USB.';
    return;
  }
  lanStatus.textContent = 'Wi-Fi ativo. Carregando QR code…';
  lanQr.src = '/api/pairing/lan-qr?' + Date.now();
}

lanQr.addEventListener('load', () => {
  if (!lanActive) return;
  lanStatus.textContent = 'Wi-Fi disponível para pareamento.';
  lanHelp.hidden = true;
  lanSteps.hidden = lanQr.hidden = false;
});
lanQr.addEventListener('error', () => {
  if (!lanActive) return;
  lanStatus.textContent = 'Wi-Fi ativo. Reabra Conexão para tentar carregar o QR code novamente.';
  lanSteps.hidden = lanQr.hidden = true;
});
async function refreshLanQr() {
  if (checkingLan) return;
  checkingLan = true;
  updateLanControls();
  lanStatus.textContent = 'Verificando a conexão por Wi-Fi…';
  try {
    const response = await fetch('/api/pairing/lan-status', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    showLanState((await response.json()).active);
  } catch {
    lanStatus.textContent = 'Não foi possível verificar o Wi-Fi. Reabra a seção para tentar novamente.';
  } finally {
    checkingLan = false;
    updateLanControls();
  }
}
lanToggle.addEventListener('click', async () => {
  const enable = !lanActive;
  checkingLan = true;
  updateLanControls();
  lanStatus.textContent = enable ? 'Ativando Wi-Fi…' : 'Desativando Wi-Fi…';
  try {
    const response = await fetch('/api/pairing/lan-' + (enable ? 'enable' : 'disable'), { method: 'POST' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Não foi possível mudar o estado do Wi-Fi.');
    showLanState(result.active);
  } catch (error) {
    lanStatus.textContent = error.message;
  } finally {
    checkingLan = false;
    updateLanControls();
  }
});

const get = (id) => document.getElementById(id);
const buttonsSection = get('desktop-buttons');
const appearanceForm = buttonsSection.querySelector('form');
const appearanceTile = buttonsSection.querySelector('.appearance-tile');
const appearanceIcon = buttonsSection.querySelector('.appearance-icon');
const appearanceSize = buttonsSection.querySelector('output');
const contrastWarning = get('button-contrast-warning');
const contrastCanvas = document.createElement('canvas');
contrastCanvas.width = contrastCanvas.height = 1;
const contrastContext = contrastCanvas.getContext('2d', { willReadFrequently: true });
const appearancePendingBar = get('appearance-pending-bar');
const appearanceApply = appearancePendingBar.querySelector('[data-appearance-apply]');
const pendingButtonStyles = new Map();
const pendingAppLogos = new Map();
let pendingBorder;
let pendingTheme;
const appearanceStatus = buttonsSection.querySelector('[data-appearance-status]');
const appearanceShortcutChoices = buttonsSection.querySelector('[data-appearance-shortcuts]');
const symbolSearch = get('symbol-search');
const symbolCategory = get('symbol-category');
const symbolView = get('symbol-view');
const symbolFavorite = get('symbol-favorite');
const iconChoices = buttonsSection.querySelector('[data-appearance-icons]');
const symbolsById = new Map(SYMBOLS.map((symbol) => [symbol.id, symbol]));
const symbolSuggestions = {
  launch: ['app-window', 'rocket', 'globe', 'desktop'],
  volume: ['speaker-high', 'speaker-low', 'speaker-none', 'headphones', 'sliders'],
  'switch-audio-output': ['headphones', 'headset', 'speaker-high', 'sliders'],
  screenshot: ['camera', 'image', 'crop'],
  'split-windows': ['layout', 'sidebar', 'app-window', 'browsers'],
  'lock-pc': ['lock', 'shield', 'fingerprint'],
  shutdown: ['power', 'moon', 'plug'],
  shortcut: ['keyboard', 'command', 'lightning', 'arrow-clockwise'],
  'custom-shortcut': ['keyboard', 'lightning', 'link', 'folder', 'app-window'],
};
const symbolGroups = { recent: readSymbolList('recent'), favorites: readSymbolList('favorites') };

function readSymbolList(group) {
  try {
    const ids = JSON.parse(localStorage.getItem(`deskdeck.symbols.${group}`) ?? '[]');
    if (Array.isArray(ids)) return [...new Set(ids.filter((id) => symbolsById.has(id)))];
  } catch {}
  return [];
}

function setSymbolList(group, ids) {
  symbolGroups[group] = ids;
  try { localStorage.setItem(`deskdeck.symbols.${group}`, JSON.stringify(ids)); } catch {}
}

function updateSymbolFavorite(id) {
  const favorite = symbolGroups.favorites.includes(id);
  symbolFavorite.disabled = !symbolsById.has(id);
  symbolFavorite.setAttribute('aria-pressed', String(favorite));
  symbolFavorite.textContent = favorite ? 'Remover símbolo dos favoritos' : 'Favoritar símbolo selecionado';
}
symbolCategory.append(new Option('Todas as categorias', ''), ...[...new Set(SYMBOLS.map(({ category }) => category))].map((category) => new Option(category)));
const symbolAliases = {
  'ph-microphone-slash': 'mutar silenciar mudo microfone',
  'ph-speaker-slash': 'mutar silenciar mudo som',
  'ph-camera': 'captura screenshot foto',
  'ph-wifi-high': 'wifi wireless internet',
};
const buttonsPage = get('buttons-page');
const buttonsFrame = get('buttons-frame');
const buttonsDevice = get('buttons-device');
const buttonsScreen = get('buttons-screen');
let gridSelection;
let pendingButtonSlot;
const touchWarning = get('buttons-touch-warning');

new ResizeObserver(() => {
  const style = getComputedStyle(buttonsDevice);
  const available = buttonsDevice.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  if (available <= 0) return;
  const scale = Math.min(1, available / 914);
  buttonsScreen.style.width = `${914 * scale}px`;
  buttonsScreen.style.height = `${411 * scale}px`;
  buttonsFrame.style.transform = `scale(${scale})`;
}).observe(buttonsDevice);

function postButtonsPreview() {
  if (!draft || buttonsSection.hidden) return;
  if (!buttonsFrame.getAttribute('src')) {
    buttonsFrame.src = '/?preview=editor&buttons=1';
    return;
  }
  const pages = structuredClone(draft);
  draft.forEach((page, pageIndex) => page.widgets.forEach((source, index) => {
    applyPendingButtonChanges(source, pages[pageIndex].widgets[index]);
  }));
  buttonsFrame.contentWindow.postMessage({
    type: 'layout-preview', pages, selected: buttonsPage.value, spotifyPlaylistsEnabled: snapshot.spotifyPlaylistsEnabled,
    buttonBorder: pendingBorder ?? draftButtonBorder, buttonTheme: pendingTheme ?? draftButtonTheme,
  }, location.origin);
  highlightButtonSelection();
}

function highlightButtonSelection() {
  buttonsFrame.contentWindow.postMessage({
    type: 'highlight-preview-button', page: buttonsPage.value, index: gridSelection,
  }, location.origin);
}

buttonsFrame.addEventListener('load', postButtonsPreview);
buttonsPage.addEventListener('change', () => {
  gridSelection = undefined;
  touchWarning.hidden = true;
  loadAppearanceSection();
});
window.addEventListener('message', ({ source, origin, data }) => {
  if (source !== buttonsFrame.contentWindow || origin !== location.origin ||
      !data || data.page !== buttonsPage.value || buttonsSection.hidden) return;
  if (data.type === 'preview-touch-size') {
    touchWarning.hidden = !data.small;
    touchWarning.textContent = data.small === 1
      ? '1 botão tem área de toque menor que 48 px.' : `${data.small} botões têm área de toque menor que 48 px.`;
    return;
  }
  const page = draft.find(({ id }) => id === data.page);
  if (!page) return;
  if (data.type === 'buttons-history') {
    if (data.offset === -1 || data.offset === 1) stepDraftHistory(data.offset);
    return;
  }
  if (data.type === 'add-preview-button' || data.type === 'move-preview-button') {
    if (![data.row, data.column, data.rows, data.columns].every(Number.isInteger) ||
        data.row < 1 || data.row > data.rows || data.column < 1 || data.column > data.columns) return;
    const { visible } = editableGrid(page);
    const coordinate = {
      row: 1 + Math.round((data.row - 1) * gridRowCount(visible, layoutGrid(visible)) / data.rows),
      column: 1 + Math.round((data.column - 1) * gridColumns(visible) / data.columns),
    };
    if (data.type === 'add-preview-button') {
      openButtonCatalog(page, coordinate);
    } else {
      const item = page.id === 'apps' ? editableGrid(page).items[data.index] : page.widgets[data.index];
      if (CATALOG.get(item?.key)?.widget.type !== 'button') return;
      selected = page.id;
      placeWidget(item, coordinate.row, coordinate.column);
      gridSelection = page.id === 'apps' ? editableGrid(page).items.indexOf(item) : page.widgets.indexOf(item);
      loadAppearanceSection();
    }
    return;
  }
  if (data.type === 'remove-preview-button') {
    const item = page.id === 'apps' ? editableGrid(page).items[data.index] : page.widgets[data.index];
    const entry = CATALOG.get(item?.key);
    if (entry?.widget.type !== 'button') return;
    if (appearancePending()) {
      appearanceStatus.textContent = 'Aplique ou descarte a aparência pendente antes de remover o botão.';
      return;
    }
    selected = page.id;
    removeWidget(item);
    gridSelection = undefined;
    loadAppearanceSection();
    appearanceStatus.textContent = `${item.custom?.label || entry.label} removido. Use Desfazer para recuperar.`;
    return;
  }
  if (data.type !== 'select-preview-button' || !appearanceShortcuts.some(({ index }) => index === data.index)) return;
  gridSelection = data.index;
  for (const radio of appearanceShortcutChoices.querySelectorAll('input')) {
    radio.checked = appearanceShortcuts[Number(radio.value)].index === gridSelection;
  }
  loadShortcutStyle();
  highlightButtonSelection();
});
const styleSamples = get('appearance-style-samples').content.firstElementChild;
for (const choice of buttonsSection.querySelectorAll('.appearance-style-choices .appearance-choice')) {
  const samples = styleSamples.cloneNode(true);
  const input = choice.querySelector('input');
  if (input.name === 'theme') samples.dataset.deckButtonTheme = input.value;
  else samples.dataset.border = input.value;
  for (const tile of samples.children) tile.insertAdjacentHTML('afterbegin', shortcutIcon(tile.dataset.icon));
  choice.lastElementChild.prepend(samples);
}

let appearanceShortcuts = [];

function selectedShortcutIndex() {
  const checked = appearanceShortcutChoices.querySelector('input:checked');
  return checked ? Number(checked.value) : -1;
}

const effectiveButtonStyle = (item) => pendingButtonStyles.has(item) ? pendingButtonStyles.get(item) : item.appearance;
const effectiveLogoOnly = (item) => pendingAppLogos.get(item) ?? (item.logoOnly === true);
const appearancePending = () => pendingButtonStyles.size > 0 || pendingAppLogos.size > 0 ||
  pendingBorder !== undefined || pendingTheme !== undefined;

function applyPendingButtonChanges(source, destination) {
  if (pendingButtonStyles.has(source)) {
    const style = pendingButtonStyles.get(source);
    if (style) destination.appearance = style;
    else delete destination.appearance;
  }
  if (pendingAppLogos.has(source)) {
    if (pendingAppLogos.get(source)) destination.logoOnly = true;
    else delete destination.logoOnly;
  }
}

function clearPendingAppearance() {
  pendingButtonStyles.clear();
  pendingAppLogos.clear();
  pendingBorder = undefined;
  pendingTheme = undefined;
}

function updateAppearancePending() {
  appearancePendingBar.hidden = !appearancePending();
  document.body.classList.toggle('has-appearance-pending', appearancePending());
  for (const [index, { item, widget }] of appearanceShortcuts.entries()) {
    const choice = appearanceShortcutChoices.children[index];
    const style = effectiveButtonStyle(item);
    if (!choice) continue;
    choice.querySelector('[data-personalized-label]').hidden = !style && !effectiveLogoOnly(item);
    const icon = choice.querySelector('.appearance-choice-icon');
    const iconName = style?.icon ?? originalButtonIcon(widget);
    if (icon.dataset.icon !== iconName) {
      const graphic = document.createElement('span');
      appendAppearanceGraphic(graphic, iconName, widget.logo);
      icon.replaceWith(graphic.firstElementChild);
    }
  }
  updateToolbar();
}

function stageAppearance() {
  const fields = appearanceForm.elements;
  const entry = appearanceShortcuts[selectedShortcutIndex()];
  if (entry?.widget.logo) {
    const logoOnly = !fields.showLabel.checked;
    if (logoOnly === (entry.item.logoOnly === true)) pendingAppLogos.delete(entry.item);
    else pendingAppLogos.set(entry.item, logoOnly);
  }
  if (entry) {
    const style = normalizeButtonAppearance(entry.widget, {
      icon: appearanceForm.querySelector('[name="icon"]:checked')?.value,
      color: fields.color.value, label: fields.showLabel.checked || entry.widget.logo ? fields.label.value : 'none', iconSize: fields.iconSize.valueAsNumber,
    });
    if (JSON.stringify(style) === JSON.stringify(entry.item.appearance)) pendingButtonStyles.delete(entry.item);
    else pendingButtonStyles.set(entry.item, style);
  }
  pendingBorder = fields.border.value === draftButtonBorder ? undefined : fields.border.value;
  pendingTheme = fields.theme.value === draftButtonTheme ? undefined : fields.theme.value;
  updateAppearancePending();
  renderButtonAppearance();
  postButtonsPreview();
}

function appendAppearanceGraphic(container, icon, logo) {
  if (logo && (!icon || icon === APP_ORIGINAL_ICON)) {
    const img = document.createElement('img');
    img.className = 'appearance-choice-icon';
    img.src = logo;
    img.alt = '';
    container.replaceChildren(img);
  } else {
    container.innerHTML = shortcutIcon(icon, 'appearance-choice-icon');
  }
  container.firstElementChild.dataset.icon = icon;
}

function appearanceIconChoice({ group, value, icon, logo, label, checked, subtitle }) {
  const choice = document.createElement('label');
  choice.className = 'appearance-choice';
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = group;
  radio.value = value;
  radio.checked = checked;
  const contents = document.createElement('span');
  appendAppearanceGraphic(contents, icon, logo);
  const caption = document.createElement('span');
  caption.textContent = label;
  contents.append(caption);
  if (subtitle) {
    const context = document.createElement('small');
    context.textContent = subtitle;
    contents.append(context);
    const personalized = document.createElement('small');
    personalized.dataset.personalizedLabel = '';
    personalized.textContent = 'Personalizado';
    personalized.hidden = true;
    contents.append(personalized);
  }
  choice.append(radio, contents);
  return choice;
}

function renderButtonAppearance() {
  const fields = appearanceForm.elements;
  const entry = appearanceShortcuts[selectedShortcutIndex()];
  const personalized = Boolean(entry && (effectiveButtonStyle(entry.item) || effectiveLogoOnly(entry.item)));
  if (entry) {
    appendAppearanceGraphic(buttonsSection.querySelector('[data-appearance-title-icon]'),
      effectiveButtonStyle(entry.item)?.icon ?? originalButtonIcon(entry.widget), entry.widget.logo);
  }
  buttonsSection.querySelector('[data-inspector-personalized]').hidden = !personalized;
  buttonsSection.querySelector('[data-appearance-reset]').disabled = !personalized;
  for (const samples of buttonsSection.querySelectorAll('.appearance-style-choices .appearance-samples')) {
    if (samples.closest('[data-appearance-themes]')) samples.dataset.border = fields.border.value;
    else samples.dataset.deckButtonTheme = fields.theme.value;
  }
  appearanceTile.dataset.color = fields.color.value;
  appearanceTile.dataset.themeRole = buttonThemeRole(entry?.widget);
  appearanceTile.dataset.label = fields.showLabel.checked ? fields.label.value : 'none';
  fields.label.disabled = !fields.showLabel.checked;
  appearanceTile.dataset.state = fields.state.value;
  appearanceTile.dataset.border = fields.border.value;
  appearanceTile.parentElement.dataset.deckButtonTheme = fields.theme.value;
  appearanceTile.style.setProperty('--appearance-icon-size', `${fields.iconSize.valueAsNumber}px`);
  appearanceSize.value = `${fields.iconSize.valueAsNumber} px`;
  const checked = appearanceForm.querySelector('[name="icon"]:checked');
  if (checked) appendAppearanceGraphic(appearanceIcon, checked.value, entry?.widget.logo);
  else appearanceIcon.replaceChildren();
  updateButtonContrast(entry);
}

function updateButtonContrast(entry) {
  contrastWarning.hidden = true;
  if (!entry || !contrastContext || buttonsSection.hidden) return;
  const style = getComputedStyle(appearanceTile);
  // Os temas com gradiente têm contraste variável ao longo do cartão.
  if (style.backgroundImage !== 'none') return;
  const context = contrastContext;
  context.fillStyle = '#171a24';
  context.fillRect(0, 0, 1, 1);
  context.fillStyle = style.backgroundColor;
  context.fillRect(0, 0, 1, 1);
  const luminance = () => {
    const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((channel) => {
      const srgb = channel / 255;
      return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    });
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const background = luminance();
  context.fillStyle = style.color;
  context.fillRect(0, 0, 1, 1);
  const foreground = luminance();
  contrastWarning.hidden = (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05) >= 4.5;
}

function renderSymbolChoices(widget, selectedIcon) {
  const canChooseSymbols = supportsCatalogSymbols(widget);
  buttonsSection.querySelector('[data-symbol-filters]').hidden = !canChooseSymbols;
  const options = buttonAppearanceIcons(widget);
  if (canChooseSymbols) {
    const view = symbolView.value;
    const filteredView = view !== 'all';
    symbolCategory.disabled = filteredView;
    const ids = view === 'suggested'
      ? (symbolSuggestions[widget.action] ?? ['lightning', 'target', 'star']).map((id) => `ph-${id}`)
      : symbolGroups[view];
    const candidates = filteredView ? ids.map((id) => symbolsById.get(id)).filter(Boolean) : SYMBOLS;
    const terms = searchText(symbolSearch.value.trim()).split(/\s+/);
    const matches = candidates.filter(({ id, label, category }) => {
      const searchable = searchText(`${label} ${category} ${symbolAliases[id] ?? ''}`);
      return (filteredView || !symbolCategory.value || category === symbolCategory.value) && terms.every((term) => searchable.includes(term));
    });
    const shown = matches.slice(0, 36);
    const selected = SYMBOLS.find(({ id }) => id === selectedIcon);
    if (selected && !shown.includes(selected)) shown.unshift(selected);
    options.push(...shown.map(({ id, label }) => [id, label]));
    get('symbol-results').textContent = matches.length > 36
      ? `Primeiros 36 de ${matches.length} símbolos. Use a busca ou a categoria para refinar.`
      : matches.length ? `${matches.length} símbolos encontrados`
        : view === 'favorites' && !candidates.length ? 'Nenhum símbolo favoritado'
          : view === 'recent' && !candidates.length ? 'Nenhum símbolo usado recentemente' : 'Nenhum símbolo encontrado';
  }
  updateSymbolFavorite(selectedIcon);
  iconChoices.replaceChildren(...options.map(([id, label]) => appearanceIconChoice({
    group: 'icon', value: id, icon: id, logo: widget?.logo, label, checked: id === selectedIcon,
  })));
}

function filterSymbols() {
  const entry = appearanceShortcuts[selectedShortcutIndex()];
  if (entry) renderSymbolChoices(entry.widget, iconChoices.querySelector('input:checked')?.value);
}
symbolSearch.addEventListener('input', filterSymbols);
symbolCategory.addEventListener('change', filterSymbols);
symbolView.addEventListener('change', filterSymbols);
symbolFavorite.addEventListener('click', () => {
  const id = iconChoices.querySelector('input:checked')?.value;
  if (!symbolsById.has(id)) return;
  const current = symbolGroups.favorites;
  setSymbolList('favorites', current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  filterSymbols();
});

function loadShortcutStyle(style) {
  const fields = appearanceForm.elements;
  const entry = appearanceShortcuts[selectedShortcutIndex()];
  const state = buttonsSection.querySelector('[data-appearance-state]');
  const preview = buttonsSection.querySelector('.appearance-preview');
  const isApp = Boolean(entry?.widget.logo);
  buttonsSection.querySelector('.appearance-individual').hidden = !entry;
  preview.hidden = !entry;
  buttonsSection.querySelector('.appearance-fields').hidden = !entry;
  const current = style ?? (entry && effectiveButtonStyle(entry.item));
  renderSymbolChoices(entry?.widget, current?.icon ?? originalButtonIcon(entry?.widget));
  if (entry) {
    const { widget, label } = entry;
    appearanceStatus.textContent = `Botão selecionado: ${label}`;
    buttonsSection.querySelector('[data-appearance-title]').textContent = `Botão: ${label}`;
    buttonsSection.querySelector('[data-appearance-action-label]').textContent = isApp ? 'Abre' : 'Ação';
    buttonsSection.querySelector('[data-appearance-action]').textContent = widget.label;
    buttonsSection.querySelector('[data-appearance-reset]').textContent = isApp ? 'Restaurar aparência original' : 'Restaurar este botão';
  }
  if (entry) {
    const { widget, label } = entry;
    appearanceTile.querySelector('strong').textContent = label;
    appearanceTile.dataset.originalIcon = widget.shortcutIcon;
    const stateful = Boolean(widget.muteSource || widget.action === 'night-light');
    state.hidden = !stateful;
    fields.state.options[0].text = widget.action === 'night-light' ? 'Ligada' : 'Normal';
    fields.state.options[1].text = widget.action === 'night-light' ? 'Desligada' : 'Mutado';
    fields.state.value = 'normal';
    fields.color.value = current?.color ?? 'default';
    fields.showLabel.checked = current?.label !== 'none' && (!isApp || style || !effectiveLogoOnly(entry.item));
    fields.label.value = current?.label === 'aside' ? 'aside' : 'below';
    fields.iconSize.value = current?.iconSize ?? DEFAULT_BUTTON_ICON_SIZE;
  }
  renderButtonAppearance();
}

function loadAppearanceSection() {
  const pageId = buttonsPage.value || selected;
  buttonsPage.replaceChildren(...(draft ?? []).map((page) => new Option(page.title, page.id)));
  if (draft?.some(({ id }) => id === pageId)) buttonsPage.value = pageId;
  const page = draft?.find(({ id }) => id === buttonsPage.value);
  const items = page?.id === 'apps' ? editableGrid(page).items : page?.widgets;
  appearanceShortcuts = items?.flatMap((item, index) => {
    const widget = CATALOG.get(item.key)?.widget;
    return widget?.logo || buttonAppearanceIcons(widget).length
      ? [{ item, widget, label: item.custom?.label || widget.label, page, index }] : [];
  }) ?? [];
  if (page?.id !== pageId || !appearanceShortcuts.some(({ index }) => index === gridSelection)) {
    gridSelection = appearanceShortcuts[0]?.index;
  }
  appearanceShortcutChoices.replaceChildren(...appearanceShortcuts.map(({ item, page, label, index, widget }, choiceIndex) => {
    const repeated = page.widgets.filter(({ key }) => key === item.key).length > 1;
    return appearanceIconChoice({
      group: 'shortcut', value: choiceIndex, icon: item.appearance?.icon ?? originalButtonIcon(widget), logo: widget.logo,
      label: repeated ? `${label} (${index + 1})` : label, subtitle: page.title, checked: index === gridSelection,
    });
  }));
  appearanceShortcutChoices.parentElement.hidden = appearanceShortcuts.length === 0;
  appearanceForm.elements.border.value = pendingBorder ?? draftButtonBorder;
  appearanceForm.elements.theme.value = pendingTheme ?? draftButtonTheme;
  appearanceStatus.textContent = appearanceShortcuts.length ? '' : 'Esta página não tem botões com aparência editável.';
  loadShortcutStyle();
  postButtonsPreview();
  updateAppearancePending();
}

appearanceForm.addEventListener('change', (event) => {
  if ([symbolCategory, symbolSearch, symbolView].includes(event.target)) return;
  if (event.target.name === 'icon') {
    const id = event.target.value;
    if (symbolsById.has(id)) setSymbolList('recent', [id, ...symbolGroups.recent.filter((value) => value !== id)].slice(0, 24));
    updateSymbolFavorite(id);
  }
  if (event.target.name === 'shortcut') {
    gridSelection = appearanceShortcuts[selectedShortcutIndex()]?.index;
    loadShortcutStyle();
    highlightButtonSelection();
  }
  else if (event.target.name === 'state') renderButtonAppearance();
  else stageAppearance();
});
appearanceForm.elements.iconSize.addEventListener('input', stageAppearance);
appearanceForm.querySelector('[data-appearance-reset]').addEventListener('click', () => {
  loadShortcutStyle({});
  stageAppearance();
});
appearanceForm.querySelector('[data-appearance-reset-global]').addEventListener('click', () => {
  appearanceForm.elements.border.value = 'default';
  appearanceForm.elements.theme.value = 'default';
  stageAppearance();
});
function applyAppearanceToDraft() {
  if (!draft || busy) return;
  for (const item of draft.flatMap((page) => page.widgets)) {
    applyPendingButtonChanges(item, item);
  }
  draftButtonBorder = pendingBorder ?? draftButtonBorder;
  draftButtonTheme = pendingTheme ?? draftButtonTheme;
  clearPendingAppearance();
  updateAppearancePending();
  render();
  if (!buttonsSection.hidden) loadAppearanceSection();
}
appearanceApply.addEventListener('click', () => {
  applyAppearanceToDraft();
  message(dirty() ? 'Aparência aplicada ao rascunho. Salve as alterações para atualizar o painel.' : 'A aparência já está aplicada.');
});
appearancePendingBar.querySelector('[data-appearance-discard]').addEventListener('click', () => {
  clearPendingAppearance();
  updateAppearancePending();
  if (!buttonsSection.hidden) loadAppearanceSection();
});
const navigation = document.querySelectorAll('.desktop-nav [data-section]');
function showSection(id) {
  for (const button of navigation) {
    const sectionId = button.getAttribute('aria-controls');
    const active = sectionId === id;
    get(sectionId).hidden = !active;
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (id === 'desktop-connection') {
    refreshLanQr();
    void updateUsbStatus();
  }
  if (id === 'desktop-buttons') loadAppearanceSection();
}
for (const button of navigation) {
  button.addEventListener('click', () => showSection(button.getAttribute('aria-controls')));
}
const pendingPairing = get('usb-pairing');
new MutationObserver(() => { get('pairing-pending').hidden = pendingPairing.hidden; })
  .observe(pendingPairing, { attributes: true, attributeFilter: ['hidden'] });
if (new URLSearchParams(location.search).has('spotify')) showSection('editor-settings');
void mountSpotifySettings();
const editor = get('editor');
const tabs = get('tabs');
const cards = get('cards');
const theme = get('editor-theme');
const themeStatus = get('editor-theme-status');
let themeNoticeTimer;
const systemLight = matchMedia('(prefers-color-scheme: light)');
const themeSettings = document.documentElement.dataset;
for (const option of theme.querySelectorAll('input')) option.checked = option.value === themeSettings.editorThemePreference;
function updateEditorTheme() {
  const preference = themeSettings.editorThemePreference;
  themeSettings.editorTheme = preference === 'system' ? (systemLight.matches ? 'light' : 'dark') : preference;
}
systemLight.addEventListener('change', updateEditorTheme);
theme.addEventListener('change', ({ target }) => {
  themeSettings.editorThemePreference = target.value;
  updateEditorTheme();
  clearTimeout(themeNoticeTimer);
  try {
    localStorage.setItem('deskdeck.editor-theme', target.value);
    themeStatus.removeAttribute('data-error');
    themeStatus.textContent = 'Salvo';
    themeNoticeTimer = setTimeout(() => { themeStatus.textContent = ''; }, 2500);
  } catch {
    themeStatus.setAttribute('data-error', '');
    themeStatus.textContent = 'Não foi possível salvar o tema neste dispositivo.';
  }
});
const title = get('title');
const catalogSearch = get('catalog-search');
const widgetPanels = get('widget-panels');
const widgetPanelsHome = get('widget-panels-home');
const widgetsDrawer = get('widgets-drawer');
const widgetsDrawerOpen = get('widgets-drawer-open');
const narrowLayout = matchMedia('(max-width: 1099px)');
const compactPreviewTools = matchMedia('(max-width: 880px), (max-height: 620px)');
const previewOptions = get('preview-options');
previewOptions.open = !compactPreviewTools.matches;
compactPreviewTools.addEventListener('change', () => { previewOptions.open = !compactPreviewTools.matches; });

function openWidgetsDrawer() {
  if (!narrowLayout.matches || widgetsDrawer.open) return;
  widgetsDrawer.append(widgetPanels);
  widgetsDrawer.showModal();
}

widgetsDrawerOpen.addEventListener('click', openWidgetsDrawer);
widgetsDrawer.addEventListener('close', () => {
  if (!widgetsDrawer.open) widgetPanelsHome.append(widgetPanels);
});
narrowLayout.addEventListener('change', () => {
  if (!narrowLayout.matches && widgetsDrawer.open) widgetsDrawer.close();
});
const showAllWidgets = get('show-all-widgets');
const addButtonFromAppearance = get('add-button-from-appearance');
let buttonsOnly = false;
const catalogList = get('catalog-list');
const catalogStatus = get('catalog-status');
const catalogCategories = get('catalog-categories');
let catalogCategory = '';
const widgetPanelTabs = [get('widgets-on-screen'), get('widgets-add')];

function showWidgetPanel(index) {
  widgetPanelTabs.forEach((control, position) => {
    const active = index === position;
    control.setAttribute('aria-selected', String(active));
    control.tabIndex = active ? 0 : -1;
    get(control.getAttribute('aria-controls')).hidden = !active;
  });
}

widgetPanelTabs.forEach((control, index) => {
  control.addEventListener('click', () => {
    showWidgetPanel(index);
    if (index === 1) catalogSearch.focus({ preventScroll: true });
  });
  control.addEventListener('keydown', (event) => {
    const target = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    showWidgetPanel(target);
    widgetPanelTabs[target].focus();
  });
});
const save = get('save');
const unsavedChanges = get('unsaved-changes');
const saveSettings = get('save-settings');
const settings = get('editor-settings');
const undo = get('undo');
const draftUndo = get('draft-undo');
const draftRedo = get('draft-redo');
const buttonsUndo = get('buttons-undo');
const buttonsRedo = get('buttons-redo');
const buttonsSave = get('buttons-save');
const buttonsSaveStatus = get('buttons-save-status');
const reset = get('reset');
const feedback = get('feedback');
const preview = get('preview');
const screen = get('device-screen');
const frame = get('device-preview');
const tabTitle = get('selected-tab-title');
const tabActions = get('tab-actions');
const tabNameField = get('tab-name-field');
const editMode = get('edit-mode');
const previewMode = get('preview-mode');
const placementGrid = get('placement-grid');
const widgetInspector = get('widget-inspector');
const uniformWidgets = get('uniform-widgets');
const addProfile = get('add-profile');
const profileDialog = get('layout-profiles');
get('placement-help-open').addEventListener('click', () => get('placement-help').showModal());
let snapshot;
let draft;
let draftButtonBorder = 'default';
let draftButtonTheme = 'default';
let selected;
let dragged;
let busy = false;
let previewUpdate;
let selectedWidget = null;
let widgetDrag;
let actionPage;
const draftHistory = [];
let historyIndex = -1;

const tab = () => draft.find((page) => page.id === selected);
const dirty = () => Boolean(draft && snapshot) &&
  (draftButtonBorder !== normalizeButtonBorder(snapshot.buttonBorder) ||
    draftButtonTheme !== normalizeButtonTheme(snapshot.buttonTheme) || JSON.stringify(draft) !== JSON.stringify(snapshot.pages));
const option = (text, value) => new Option(text, value);

function message(text, error = false) {
  feedback.textContent = text;
  feedback.toggleAttribute('data-error', error);
}

function updateToolbar() {
  const layoutDirty = dirty();
  const weatherDirty = weatherLocationDirty();
  const hasChanges = layoutDirty || weatherDirty;
  const cannotSave = busy || appearancePending() || (layoutDirty && draft.some((page) => !page.title.trim()));
  unsavedChanges.hidden = !hasChanges;
  save.disabled = cannotSave || !hasChanges;
  saveSettings.disabled = busy || !weatherDirty;
  undo.disabled = busy || appearancePending() || !snapshot?.canUndo || layoutDirty;
  reset.disabled = busy || !snapshot;
  if (draft) {
    const state = JSON.stringify({ pages: draft, buttonBorder: draftButtonBorder, buttonTheme: draftButtonTheme });
    if (draftHistory[historyIndex] !== state) {
      draftHistory.splice(historyIndex + 1, draftHistory.length, state);
      if (draftHistory.length > 51) draftHistory.shift();
      historyIndex = draftHistory.length - 1;
    }
  }
  draftUndo.disabled = busy || appearancePending() || historyIndex <= 0;
  draftRedo.disabled = busy || appearancePending() || historyIndex >= draftHistory.length - 1;
  buttonsUndo.disabled = draftUndo.disabled;
  buttonsRedo.disabled = draftRedo.disabled;
  buttonsSave.disabled = busy || !draft || !(layoutDirty || appearancePending()) || draft.some((page) => !page.title.trim());
}

function stepDraftHistory(offset) {
  if ((offset < 0 ? draftUndo : draftRedo).disabled) return;
  const { pages, buttonBorder, buttonTheme } = JSON.parse(draftHistory[historyIndex + offset]);
  historyIndex += offset;
  draft = pages;
  draftButtonBorder = buttonBorder;
  draftButtonTheme = buttonTheme;
  if (!tab()) selected = pages[0].id;
  selectedWidget = null;
  pendingButtonSlot = undefined;
  render();
  if (!buttonsSection.hidden) {
    gridSelection = undefined;
    loadAppearanceSection();
    appearanceStatus.textContent = offset < 0 ? 'Alteração desfeita' : 'Alteração refeita';
  }
  message(offset < 0 ? 'Alteração desfeita no rascunho.' : 'Alteração refeita no rascunho.');
}

draftUndo.addEventListener('click', () => stepDraftHistory(-1));
draftRedo.addEventListener('click', () => stepDraftHistory(1));
buttonsUndo.addEventListener('click', () => stepDraftHistory(-1));
buttonsRedo.addEventListener('click', () => stepDraftHistory(1));
get('desktop-panel').addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || !draft || event.target.closest('input, select, textarea, [contenteditable="true"]') ||
      document.querySelector('dialog[open], #tab-actions:popover-open')) return;
  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  if (modifier && ['z', 'y'].includes(key)) {
    event.preventDefault();
    stepDraftHistory(key === 'y' || event.shiftKey ? 1 : -1);
    return;
  }
  if (editor.dataset.mode !== 'edit') return;
  if (modifier && key === 'f') {
    event.preventDefault();
    showWidgetPanel(1);
    openWidgetsDrawer();
    catalogSearch.focus();
  } else if (selectedWidget && (key === 'escape' || key === 'delete' || (modifier && key === 'd'))) {
    event.preventDefault();
    const item = selectedWidget;
    if (key === 'escape') {
      selectedWidget = null;
      renderGrid();
      renderWidgetList();
      focusGridWidget(item);
    } else if (key === 'delete') {
      removeWidget(item);
      placementGrid.querySelector('.grid-widget-select, .grid-cell:not(:disabled)')?.focus();
    } else duplicateWidget(item);
  }
});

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
  const { scrollLeft, scrollTop } = tabs;
  tabs.replaceChildren(...draft.map((page, i) => {
    const row = document.createElement('li');
    const choose = button(page.title || 'Sem nome', page.title || 'Sem nome', () => {
      selected = page.id;
      selectedWidget = null;
      pendingButtonSlot = undefined;
      render();
    });
    choose.className = 'tab-select ghost';
    const label = document.createElement('span');
    label.textContent = choose.textContent;
    choose.innerHTML = shortcutIcon(tabIcons.get(page.id) ?? 'splitWindows', 'tab-icon');
    choose.append(label);
    const count = document.createElement('small');
    count.className = 'tab-count';
    count.textContent = page.widgets.length;
    count.setAttribute('aria-label', `${page.widgets.length} widgets`);
    choose.append(count);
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
      const actions = button('⋯', 'Ações de ' + (page.title || 'aba'), () => {
        if (tabActions.matches(':popover-open')) tabActions.hidePopover();
        actionPage = page.id;
        get('remove-tab').disabled = draft.length <= 1;
        get('duplicate-tab').disabled = draft.length >= 10;
        const rect = actions.getBoundingClientRect();
        tabActions.style.left = Math.max(6, Math.min(innerWidth - 166, rect.left)) + 'px';
        tabActions.showPopover();
        tabActions.style.top = Math.max(6, Math.min(innerHeight - tabActions.offsetHeight - 6, rect.bottom + 4)) + 'px';
        get('rename-tab').focus();
      });
      actions.setAttribute('aria-controls', 'tab-actions');
      row.append(actions);
    }
    return row;
  }));
  tabs.scrollLeft = scrollLeft;
  tabs.scrollTop = scrollTop;
  tabs.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
}

const noWidgetSpace = 'Sem espaço para o widget. Remova ou diminua um widget primeiro.';

function firstFreeSlot(occupied, columns, rows, { span: width, rows: height = 1 }, anchor) {
  for (let row = anchor?.row ?? 1; row + height - 1 <= rows && (!anchor || row === anchor.row); row++) {
    for (let column = anchor?.column ?? 1; column + width - 1 <= columns && (!anchor || column === anchor.column); column++) {
      const slot = { row, column, width, height };
      if (!occupied.some((other) => gridOverlaps(other, slot))) return slot;
    }
  }
}

function largestFreeSlot(occupied, columns, rows, anchor) {
  let best;
  for (let height = rows; height >= 1; height--) {
    for (let width = columns; width >= 1; width--) {
      if (best && width * height <= best.width * best.height) break;
      for (let row = anchor?.row ?? 1; row + height - 1 <= rows && (!anchor || row === anchor.row); row++) {
        for (let column = anchor?.column ?? 1; column + width - 1 <= columns && (!anchor || column === anchor.column); column++) {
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

function fitNewWidget(page, item, useAvailableSize = false, anchor) {
  const { refined, visible } = editableGrid(page);
  const candidate = { ...item };
  delete candidate.position;
  const placements = layoutGrid(useAvailableSize ? visible : { ...visible, widgets: [...visible.widgets, candidate] });
  const requested = useAvailableSize ? undefined : placements.pop();
  const rows = visible.gridRows ?? gridRowCount(visible, placements);
  const cols = gridColumns(visible);
  const slot = useAvailableSize ? firstFreeSlot(placements, cols, rows, newWidget(item.key), anchor)
      ?? largestFreeSlot(placements, cols, rows, anchor)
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
  if (catalogDrag) {
    event.preventDefault();
    const key = catalogDrag;
    catalogDrag = null;
    pendingButtonSlot = { page: tab().id, coordinate: gridCellAt(event) };
    catalogList.querySelector(`[data-key="${CSS.escape(key)}"]`)?.click();
    return;
  }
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

function resizeHandle(tile, item, slot, cols, rows, label, occupied) {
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
    const collision = occupied.some((other) => other !== slot && gridOverlaps(other, { ...slot, ...drag.size }));
    tile.dataset.resizeTarget = collision ? 'blocked' : 'available';
    tile.style.gridArea = `${slot.row} / ${slot.column} / span ${drag.size.height} / span ${drag.size.width}`;
  });
  handle.addEventListener('pointerup', () => {
    if (!drag) return;
    const { size } = drag;
    drag = null;
    delete tile.dataset.resizing;
    delete tile.dataset.resizeTarget;
    commit(size);
  });
  handle.addEventListener('pointercancel', () => {
    if (!drag) return;
    drag = null;
    delete tile.dataset.resizing;
    delete tile.dataset.resizeTarget;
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
    const free = !slots.some((slot) => gridOverlaps(slot, { row, column, width: 1, height: 1 }));
    const cell = button(free ? '+' : '', `Adicionar widget na linha ${row}, coluna ${column}`, () => {
      pendingButtonSlot = { page: page.id, coordinate: { row, column } };
      buttonsOnly = false;
      catalogCategory = '';
      catalogSearch.value = '';
      renderCatalog();
      showWidgetPanel(1);
      openWidgetsDrawer();
      catalogSearch.focus();
    }, !free);
    cell.className = 'grid-cell';
    cell.tabIndex = free ? 0 : -1;
    cell.style.gridArea = `${row} / ${column}`;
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
      widgetInspector.scrollIntoView({ block: 'nearest', container: 'nearest' });
      focusGridWidget(item);
    });
    tile.className = 'grid-widget';
    tile.draggable = true;
    tile.style.gridArea = `${row} / ${column} / span ${height} / span ${width}`;
    tile.toggleAttribute('data-selected', selectedWidget === item);
    selectTile.className = 'grid-widget-select';
    selectTile.setAttribute('aria-label', `${label} na grade, linha ${row}, coluna ${column}, ${width} por ${height}`);
    const name = document.createElement('span');
    name.textContent = label;
    selectTile.append(widgetListIcon(CATALOG.get(item.key).widget), name);
    selectTile.setAttribute('aria-pressed', selectedWidget === item);
    selectTile.addEventListener('keydown', (event) => {
      const delta = arrowDirections[event.key];
      if (!delta || event.altKey || event.ctrlKey || event.metaKey || (equalSize && event.shiftKey)) return;
      event.preventDefault();
      if (event.shiftKey) {
        placeWidget(item, row, column, { width: Math.max(1, width + delta[0]), height: Math.max(1, height + delta[1]) });
      } else placeWidget(item, row + delta[1], column + delta[0]);
      focusGridWidget(item);
    });
    tile.append(selectTile);
    if (selectedWidget === item && width >= 2 && height >= 2) {
      const actions = document.createElement('div');
      actions.className = 'grid-widget-actions';
      actions.append(button('⧉', 'Duplicar ' + label, () => duplicateWidget(item), page.widgets.length >= 24),
        button('×', 'Remover ' + label, () => removeWidget(item)));
      const widget = CATALOG.get(item.key).widget;
      if (supportsAppMonitor(widget) || widget.action === 'custom-shortcut') {
        actions.prepend(button('⚙', 'Configurar ' + label, () => {
          openWidgetsDrawer();
          widgetInspector.querySelector('[aria-label^="Monitor de destino"], [aria-label="Nome do atalho"]')?.focus();
        }));
      }
      tile.append(actions);
    }
    if (!equalSize) tile.append(resizeHandle(tile, item, slot, cols, Math.min(rows, GRID_ROWS), label, slots));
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
  let targetCell;
  const clearTarget = () => {
    if (targetCell) delete targetCell.dataset.target;
    targetCell = null;
  };
  placementGrid.ondragover = (event) => {
    if (!widgetDrag && !catalogDrag) return;
    event.preventDefault();
    const { row, column } = gridCellAt(event);
    const cell = cells[(row - 1) * cols + column - 1];
    if (!cell || cell === targetCell) return;
    clearTarget();
    targetCell = cell;
    if (catalogDrag) {
      cell.dataset.target = equalSize || !cell.disabled ? 'available' : 'blocked';
    } else {
      const index = items.indexOf(widgetDrag.item);
      const canMove = equalSize || (index >= 0 && rows <= GRID_ROWS &&
        moveGridWidget(slots, index, row - widgetDrag.rowOffset, column - widgetDrag.columnOffset, cols, rows));
      cell.dataset.target = canMove ? 'available' : 'blocked';
    }
  };
  placementGrid.ondragleave = (event) => {
    if (!placementGrid.contains(event.relatedTarget)) clearTarget();
  };
  placementGrid.ondrop = clearTarget;
  placementGrid.ondragend = clearTarget;
}

placementGrid.addEventListener('drop', dropWidget);
let catalogDrag;

function renderPreview() {
  if (editor.dataset.mode !== 'preview') return;
  cancelAnimationFrame(previewUpdate);
  previewUpdate = requestAnimationFrame(() => {
    if (draft) frame.contentWindow?.postMessage({
      type: 'layout-preview', pages: draft, selected, spotifyPlaylistsEnabled: snapshot.spotifyPlaylistsEnabled,
      buttonBorder: draftButtonBorder,
      buttonTheme: draftButtonTheme,
    }, location.origin);
  });
}

function sizePreview() {
  const devices = { phone: [914, 411], compact: [740, 360], tablet: [1024, 768] };
  const dimensions = devices[get('preview-device').value];
  const [width, height] = get('preview-orientation').value === 'portrait' ? [...dimensions].reverse() : dimensions;
  editor.style.setProperty('--device-ratio', width / height);
  editor.style.setProperty('--device-width', width + 'px');
  editor.style.setProperty('--device-height', height + 'px');
  const available = preview.clientWidth - 10;
  if (available <= 0) return;
  const availableHeight = Math.max(160, get('preview-panel').clientHeight - 80);
  const scale = get('preview-zoom').value === 'actual' ? 1 : Math.min(1, available / width, availableHeight / height);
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
  const terms = searchText(catalogSearch.value.trim()).split(/\s+/);
  const entries = [...CATALOG].filter(([, entry]) => !buttonsOnly || entry.widget.type === 'button');
  const categories = ['', ...new Set(entries.map(([, entry]) => entry.section))];
  catalogCategories.replaceChildren(...categories.map((category) => {
    const label = category || 'Todos';
    const filter = button(label, label, () => {
      catalogCategory = category;
      renderCatalog();
      catalogCategories.querySelector('[aria-pressed="true"]')?.focus();
    });
    filter.setAttribute('aria-pressed', String(category === catalogCategory));
    return filter;
  }));
  const matches = entries.filter(([, entry]) => {
    const aliases = { CPU: 'processador temperatura', GPU: 'placa de video graficos temperatura', RAM: 'memoria ddr', Rede: 'wifi internet upload download' };
    const searchable = searchText(`${entry.label} ${entry.section} ${entry.description} ${aliases[entry.label] ?? ''}`);
    return (!catalogCategory || entry.section === catalogCategory) && terms.every((term) => searchable.includes(term));
  });
  get('catalog-title').textContent = buttonsOnly ? 'Adicionar um botão' : 'Adicionar um widget';
  showAllWidgets.hidden = !buttonsOnly;
  catalogSearch.setAttribute('aria-label', buttonsOnly ? 'Pesquisar botões' : 'Pesquisar widgets');
  catalogSearch.placeholder = buttonsOnly ? 'Pesquisar botões…' : `Pesquisar ${CATALOG.size} widgets…`;
  const full = tab().widgets.length >= 24;
  const count = matches.length === 1 ? '1 widget' : `${matches.length} widgets`;
  catalogStatus.textContent = full ? 'Esta aba já tem 24 widgets.' : matches.length ? `${count} de ${entries.length}` : 'Nenhum widget encontrado. Limpe a busca ou escolha outra categoria.';
  catalogList.replaceChildren(...matches.map(([key, entry]) => {
    const row = document.createElement('li');
    const add = button('', `Adicionar ${entry.label} · ${entry.section}`, () => {
      const page = tab();
      if (page.widgets.length >= 24) return;
      const apps = page.id === 'apps';
      const item = { key, span: null };
      if (apps) applyAppsOrder(page, editableGrid(page).items);
      else if (!fitNewWidget(page, item, true, pendingButtonSlot?.page === page.id ? pendingButtonSlot.coordinate : undefined)) {
        catalogStatus.textContent = noWidgetSpace;
        return;
      }
      page.widgets.push(item);
      pendingButtonSlot = undefined;
      selectedWidget = apps ? null : item;
      render();
      const index = editableGrid(page).items.indexOf(item);
      const tile = placementGrid.querySelectorAll('.grid-widget')[index];
      if (tile && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        tile.animate([{ boxShadow: 'inset 0 0 0 2px var(--brand-accent)' }, { boxShadow: 'inset 0 0 0 0 transparent' }], 650);
      }
      cards.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', container: 'nearest' });
      const next = [...catalogList.querySelectorAll('button')].find((element) => element.dataset.key === key);
      const shortcutName = buttonsOnly && entry.widget.action === 'custom-shortcut'
        ? widgetInspector.querySelector('input[aria-label="Nome do atalho"]') : null;
      if (shortcutName) shortcutName.focus();
      else if (next && !next.disabled) next.focus({ preventScroll: true });
      else catalogSearch.focus();
      message(`${entry.label} adicionado à aba ${page.title || 'sem nome'}.`);
    }, full);
    add.className = 'catalog-item';
    add.dataset.key = key;
    add.draggable = !full && !narrowLayout.matches;
    add.addEventListener('dragstart', (event) => {
      catalogDrag = key;
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData('text/plain', key);
    });
    add.addEventListener('dragend', () => { catalogDrag = null; });
    const icon = widgetListIcon(entry.widget);
    icon.classList.add('catalog-thumbnail');
    icon.dataset.type = entry.widget.type;
    const copy = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'catalog-name';
    name.textContent = entry.label;
    const description = document.createElement('span');
    description.className = 'catalog-description';
    description.textContent = entry.description;
    copy.append(name, description);
    const details = document.createElement('small');
    details.className = 'widget-dimensions';
    const size = newWidget(key);
    const suggested = tab().id === 'apps' ? 'Tamanho automático' : `Sugestão ${size.span} × ${size.rows ?? 1}`;
    details.textContent = suggested + (tab().widgets.some((item) => item.key === key) ? ' · Já na aba' : '');
    copy.append(details);
    const plus = document.createElement('span');
    plus.setAttribute('aria-hidden', 'true');
    plus.textContent = '+';
    add.append(icon, copy, plus);
    row.append(add);
    return row;
  }));
}

function render() {
  const items = new Set(draft.flatMap((page) => page.widgets));
  for (const item of pendingButtonStyles.keys()) {
    if (!items.has(item)) pendingButtonStyles.delete(item);
  }
  for (const item of pendingAppLogos.keys()) {
    if (!items.has(item)) pendingAppLogos.delete(item);
  }
  const page = tab();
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
  updateAppearancePending();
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
  const { visible, items } = editableGrid(page);
  const positions = new Map(layoutGrid(visible).map((slot, index) => [items[index], slot]));
  const cardsInOrder = [...positions.keys()].sort((first, second) => {
    const a = positions.get(first);
    const b = positions.get(second);
    return a.row - b.row || a.column - b.column;
  });
  cardsInOrder.push(...page.widgets.filter((item) => !positions.has(item)));
  get('widgets-empty').hidden = cardsInOrder.length > 0;
  widgetInspector.replaceChildren();
  if (!page.widgets.includes(selectedWidget)) {
    const hint = document.createElement('p');
    hint.textContent = 'Selecione um widget na prévia para editar.';
    widgetInspector.append(hint);
  }
  widgetInspector.hidden = false;
  cards.replaceChildren(...cardsInOrder.map((item) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = item.custom?.label || CATALOG.get(item.key).label;
    const widget = CATALOG.get(item.key).widget;
    const choose = button('', 'Selecionar widget', () => {
      selectedWidget = item;
      renderWidgetList();
      renderGrid();
      placementGrid.querySelector('.grid-widget[data-selected]')?.scrollIntoView({ block: 'nearest', container: 'nearest' });
      cards.querySelector('[aria-pressed="true"]')?.focus();
    });
    choose.className = 'widget-list-select';
    choose.setAttribute('aria-pressed', String(selectedWidget === item));
    choose.setAttribute('aria-label', 'Selecionar ' + name.textContent);
    const copy = document.createElement('span');
    const dimensions = document.createElement('small');
    dimensions.className = 'widget-dimensions';
    const slot = positions.get(item);
    dimensions.textContent = slot ? `${slot.width} × ${slot.height} · Linha ${slot.row}, coluna ${slot.column}` : 'Indisponível na prévia';
    copy.append(name, dimensions);
    choose.append(widgetListIcon(widget), copy);
    row.append(choose);
    if (selectedWidget !== item) return row;
    const settingsTitle = document.createElement('h3');
    settingsTitle.textContent = name.textContent;
    const summary = dimensions.cloneNode(true);
    const controls = document.createElement('div');
    controls.className = 'widget-settings-controls';
    settingsTitle.prepend(widgetListIcon(widget));
    widgetInspector.append(settingsTitle, summary, controls);
    const moveControls = document.createElement('div');
    moveControls.className = 'inspector-move';
    moveControls.setAttribute('role', 'group');
    moveControls.setAttribute('aria-label', 'Mover na grade');
    if (slot) {
      for (const [label, columnOffset, rowOffset] of [['←', -1, 0], ['↑', 0, -1], ['↓', 0, 1], ['→', 1, 0]]) {
        const direction = { '←': 'esquerda', '↑': 'cima', '↓': 'baixo', '→': 'direita' }[label];
        moveControls.append(button(label, 'Mover para ' + direction, () => {
          placeWidget(item, slot.row + rowOffset, slot.column + columnOffset);
          widgetInspector.querySelector(`[aria-label="Mover para ${direction}"]`)?.focus();
        }));
      }
      controls.append(moveControls);
    }
    if (slot && !equalSize) {
      for (const [label, property, limit] of [
        ['Largura', 'width', gridColumns(visible) - slot.column + 1],
        ['Altura', 'height', gridRowCount(visible, layoutGrid(visible)) - slot.row + 1],
      ]) {
        const field = document.createElement('label');
        field.textContent = label;
        const input = document.createElement('input');
        input.type = 'number';
        input.min = 1;
        input.max = limit;
        input.value = slot[property];
        input.addEventListener('change', () => {
          if (!input.value || !input.checkValidity()) {
            input.value = slot[property];
            return;
          }
          placeWidget(item, slot.row, slot.column, { ...slot, [property]: input.valueAsNumber });
          if (input.isConnected) input.value = slot[property];
          else widgetInspector.querySelectorAll('input[type="number"]')[property === 'width' ? 0 : 1]?.focus();
        });
        field.append(input);
        controls.append(field);
      }
    }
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
      if (pendingButtonStyles.has(item)) pendingButtonStyles.set(moved, pendingButtonStyles.get(item));
      if (pendingAppLogos.has(item)) pendingAppLogos.set(moved, pendingAppLogos.get(item));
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
        settingsTitle.lastChild.textContent = name.textContent;
        renderGrid();
        updateToolbar();
      }
      destination.placeholder = { site:'https://exemplo.com', folder:'C:\\Projetos', app:'ex.: discord', keys:'ex.: CTRL + SHIFT + M' }[kind.value];
      for (const field of [nameInput, kind, destination]) field.addEventListener('input', update);
      controls.append(nameInput, kind, destination);
    }
    const remove = button('Remover', 'Remover ' + name.textContent, () => removeWidget(item));
    remove.className = 'danger';
    controls.append(target,
      button('Duplicar', 'Duplicar ' + name.textContent, () => duplicateWidget(item), page.widgets.length >= 24),
      remove);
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

function duplicateWidget(item) {
  const page = tab();
  if (!page.widgets.includes(item) || page.widgets.length >= 24) return;
  const copy = structuredClone(item);
  delete copy.position;
  if (page.id === 'apps') applyAppsOrder(page, editableGrid(page).items);
  else if (!fitNewWidget(page, copy)) {
    message(noWidgetSpace, true);
    return;
  }
  page.widgets.push(copy);
  if (pendingButtonStyles.has(item)) pendingButtonStyles.set(copy, { ...pendingButtonStyles.get(item) });
  if (pendingAppLogos.has(item)) pendingAppLogos.set(copy, pendingAppLogos.get(item));
  selectedWidget = copy;
  render();
  focusGridWidget(copy);
}

function switchMode(mode) {
  const editing = mode === 'edit';
  editor.dataset.mode = mode;
  editMode.setAttribute('aria-pressed', editing);
  previewMode.setAttribute('aria-pressed', !editing);
  get('edit-panel').hidden = !editing;
  widgetsDrawerOpen.hidden = !editing;
  get('preview-grid-option').hidden = !editing;
  get('preview-panel').hidden = editing;
  renderTabs();
  if (editing) {
    renderGrid();
    renderCatalog();
  }
  if (!editing) {
    sizePreview();
    renderPreview();
  }
  message('');
}

function load(data, preserveHistory = false) {
  if (!preserveHistory) {
    draftHistory.length = 0;
    historyIndex = -1;
  }
  clearPendingAppearance();
  snapshot = data;
  draft = structuredClone(data.pages);
  draftButtonBorder = normalizeButtonBorder(data.buttonBorder);
  draftButtonTheme = normalizeButtonTheme(data.buttonTheme);
  selectedWidget = null;
  if (!tab()) selected = draft[0].id;
  editor.hidden = false;
  addButtonFromAppearance.disabled = false;
  render();
  if (!buttonsSection.hidden) loadAppearanceSection();
}

async function apply(operation, notice) {
  const onlyWeather = operation === 'save-settings';
  busy = true;
  editor.inert = true;
  settings.inert = true;
  updateToolbar();
  if (onlyWeather) saveSettings.textContent = 'Salvando…';
  else message('Salvando alterações…');
  if (!buttonsSection.hidden) buttonsSaveStatus.textContent = 'Salvando…';
  let layoutSaved = false;
  try {
    if (operation !== 'save-settings' && (operation !== 'save' || dirty())) {
      const response = await fetch('/api/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation, revision: snapshot.revision,
          ...(operation === 'save' ? { pages: draft, buttonBorder: draftButtonBorder, buttonTheme: draftButtonTheme } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      if (operation === 'save') {
        const savedPages = new Map(data.pages.map((page) => [page.id, page]));
        const appearancePreserved = draft.every((page) => page.widgets.every((item, index) => {
          if (!item.appearance && !item.logoOnly) return true;
          const saved = savedPages.get(page.id)?.widgets[index];
          const expected = item.appearance;
          return saved?.key === item.key && Boolean(saved.logoOnly) === Boolean(item.logoOnly) &&
            (!expected || Object.keys(expected).every((field) => saved.appearance?.[field] === expected[field]));
        }));
        const globalAppearancePreserved = data.buttonTheme === draftButtonTheme && data.buttonBorder === draftButtonBorder;
        if (!appearancePreserved || !globalAppearancePreserved) {
          snapshot = data;
          throw new Error('O servidor não gravou toda a aparência. O rascunho foi mantido. Reinicie o servidor atualizado e tente salvar novamente.');
        }
      }
      load(data);
      layoutSaved = true;
    }
    if ((operation === 'save' || operation === 'save-settings') && weatherLocationDirty()) {
      try {
        await saveWeatherLocation();
      } catch {
        const weatherStatus = get('weather-status');
        weatherStatus.textContent = 'Não foi possível salvar a cidade. Tente novamente.';
        weatherStatus.setAttribute('data-error', '');
        throw new Error(layoutSaved ? 'Layout salvo. Não foi possível salvar a cidade. Tente novamente.' : 'Não foi possível salvar a cidade. Tente novamente.');
      }
    }
    if (!onlyWeather) {
      message(notice);
      if (!buttonsSection.hidden) buttonsSaveStatus.textContent = notice;
    }
  } catch (error) {
    if (!onlyWeather) {
      const detail = error.message || 'Não foi possível aplicar o layout.';
      message(detail, true);
      if (!buttonsSection.hidden) buttonsSaveStatus.textContent = detail;
    }
  } finally {
    if (onlyWeather) saveSettings.textContent = 'Salvar cidade';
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
function renameTab() {
  tabNameField.hidden = false;
  tabTitle.hidden = true;
  title.select();
  title.focus();
}
tabTitle.addEventListener('click', renameTab);
title.addEventListener('blur', () => {
  tabNameField.hidden = true;
  tabTitle.hidden = false;
});
title.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== 'Escape') return;
  event.preventDefault();
  title.blur();
  tabTitle.focus();
});
get('rename-tab').addEventListener('click', () => {
  tabActions.hidePopover();
  selected = actionPage;
  selectedWidget = null;
  render();
  renameTab();
});
get('duplicate-tab').addEventListener('click', () => {
  if (draft.length >= 10) return;
  const source = draft.find((page) => page.id === actionPage);
  const copy = structuredClone(source);
  copy.id = crypto.randomUUID();
  copy.title = (source.title.slice(0, 24) + ' (cópia)').trim();
  draft.splice(draft.indexOf(source) + 1, 0, copy);
  tabActions.hidePopover();
  selected = copy.id;
  selectedWidget = null;
  render();
  tabTitle.focus();
});
editMode.addEventListener('click', () => switchMode('edit'));
previewMode.addEventListener('click', () => switchMode('preview'));
new ResizeObserver(sizePreview).observe(preview);
new ResizeObserver(sizePreview).observe(get('preview-panel'));
for (const control of ['preview-device', 'preview-orientation', 'preview-zoom']) {
  get(control).addEventListener('change', sizePreview);
}
get('preview-grid-visibility').addEventListener('change', (event) => {
  placementGrid.toggleAttribute('data-hide-grid', !event.target.checked);
});
frame.addEventListener('load', renderPreview);
catalogSearch.addEventListener('input', renderCatalog);
function openButtonCatalog(page, coordinate) {
  pendingButtonSlot = coordinate ? { page: page.id, coordinate } : undefined;
  if (selected !== page.id) {
    selected = page.id;
    selectedWidget = null;
  }
  buttonsOnly = true;
  catalogCategory = '';
  catalogSearch.value = '';
  showSection('desktop-panel');
  switchMode('edit');
  render();
  showWidgetPanel(1);
  openWidgetsDrawer();
  catalogSearch.focus();
}
addButtonFromAppearance.addEventListener('click', () => {
  openButtonCatalog(draft.find(({ id }) => id === buttonsPage.value) ?? tab());
});
showAllWidgets.addEventListener('click', () => {
  pendingButtonSlot = undefined;
  buttonsOnly = false;
  catalogCategory = '';
  renderCatalog();
  catalogSearch.focus({ preventScroll: true });
});
get('add-tab').addEventListener('click', () => {
  selected = crypto.randomUUID();
  selectedWidget = null;
  draft.push({ id: selected, title: 'Nova aba', cols: null, widgets: [] });
  render();
  renameTab();
});
addProfile.addEventListener('click', () => {
  profileDialog.returnValue = '';
  profileDialog.showModal();
});
profileDialog.addEventListener('close', () => {
  const profile = profileDialog.returnValue;
  if (draft.length >= 10 || !['jogo', 'filme', 'trabalho'].includes(profile)) return;
  selected = crypto.randomUUID();
  selectedWidget = null;
  const page = createProfilePage(profile, selected);
  draft.push(page);
  render();
  switchMode('preview');
  message(`Aba ${page.title} adicionada à prévia. Salve para aplicar ao painel.`);
});
get('remove-tab').addEventListener('click', () => {
  const i = draft.findIndex((page) => page.id === actionPage);
  if (i < 0 || draft.length <= 1 || !confirm(`Remover a aba “${draft[i].title}”?`)) return;
  tabActions.hidePopover();
  const wasSelected = selected === actionPage;
  draft.splice(i, 1);
  if (wasSelected) {
    selected = draft[Math.min(i, draft.length - 1)].id;
    selectedWidget = null;
  }
  render();
  tabTitle.focus();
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
buttonsSave.addEventListener('click', () => {
  if (appearancePending()) applyAppearanceToDraft();
  void apply('save', 'Alterações salvas. Os painéis conectados serão atualizados.');
});
saveSettings.addEventListener('click', () => apply('save-settings', 'Cidade salva. Os painéis conectados serão atualizados.'));
get('export-layout').addEventListener('click', () => {
  if (!draft) return;
  const layout = { pages: draft, buttonBorder: draftButtonBorder, buttonTheme: draftButtonTheme };
  const url = URL.createObjectURL(new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' }));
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
    const { pages, buttonBorder, buttonTheme } = JSON.parse(await file.text());
    const response = await fetch('/api/layout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'import-preview', pages, buttonBorder, buttonTheme }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message);
    if ((dirty() || appearancePending()) && !confirm('Substituir o rascunho atual pelo layout importado?')) return;
    const base = snapshot;
    load({ ...base, pages: result.pages, buttonBorder: result.buttonBorder, buttonTheme: result.buttonTheme }, true);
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
  if ((dirty() || appearancePending()) && !confirm('Descartar as alterações desta edição e restaurar o layout padrão?')) return;
  apply('default', 'Layout padrão restaurado.');
});
window.addEventListener('beforeunload', (event) => {
  if (!dirty() && !appearancePending() && !weatherLocationDirty()) return;
  event.preventDefault();
  event.returnValue = '';
});

try {
  const response = await fetch('/api/layout');
  if (!response.ok) throw new Error();
  load(await response.json());
  frame.src = '/?preview=editor';
  message('');
} catch {
  message('O editor precisa do servidor DeskDeck em execução. Reinicie o servidor e recarregue esta página.', true);
}
