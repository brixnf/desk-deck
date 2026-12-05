import { APP_ORIGINAL_ICON, BUTTON_ACCENTS, DEFAULT_LAYOUT, DEFAULT_BUTTON_ICON_SIZE, buttonThemeRole, normalizeButtonBorder, normalizeButtonTheme, resolveLayout } from './layout.js';
import { spotifyPlaylists } from './spotify.js?v=2';
import { historyChart } from './history.js';
import { weather } from './weather.js?v=2';
import { shortcutIcon } from './shortcut-icons.js?v=8';
import { mountCodexLimits } from './codex-limits.js';
import { mountVolumeControl } from './volume-control.js?v=2';
import { coverAccent } from './media-accent.js';
import { ensurePaired } from './pairing.js?v=5';

const previewMode = new URLSearchParams(location.search).get('preview') === 'editor' && window.parent !== window;
const buttonsPreview = previewMode && new URLSearchParams(location.search).get('buttons') === '1';
let buttonsPreviewPage;
if (!previewMode) await ensurePaired({ offerUsb: window.parent === window });
if (previewMode) document.body.classList.add('layout-preview');
let bus = new EventTarget();
let previewRender;
const previewData = new Map();
let previewStatus = 'offline';
function emit(type, detail) {
  if (previewMode && type === 'data') previewData.set(detail.source, detail);
  if (previewMode && type === 'status') {
    previewStatus = detail;
    if (detail === 'offline') previewData.clear();
  }
  bus.dispatchEvent(new CustomEvent(type, { detail }));
}
let ws;
let nextRequestId = 0;
let lastPcReply;
let mediaSnapshot;
let followSpotifyUntil = 0;
document.addEventListener('spotify-playback-started', () => {
  followSpotifyUntil = Date.now() + 10000;
});
let selectedMedia;

const splitDialog = document.getElementById('split-windows');
const openSplitPicker = splitDialog && createSplitPicker(splitDialog);
const discordSoundPicker = document.getElementById('discord-sound-picker');
const openDiscordSoundPicker = discordSoundPicker && createDiscordSoundPicker(discordSoundPicker);

function createDiscordSoundPicker(dialog) {
  const channel = dialog.querySelector('.sound-picker-channel');
  const status = dialog.querySelector('[role="status"]');
  const options = dialog.querySelector('.sound-picker-list');
  const leave = dialog.querySelector('[data-leave-voice]');
  let pending;
  let connected = false;

  function updateControls() {
    for (const button of options.querySelectorAll('button')) button.disabled = Boolean(pending);
    leave.disabled = Boolean(pending) || !connected;
  }

  function request(action, message, params, name) {
    pending = { id: ++nextRequestId, action, name };
    status.textContent = message;
    if (!send({ type: 'action', id: action, requestId: pending.id, params })) {
      pending = undefined;
      status.textContent = 'PC desconectado.';
    }
    updateControls();
  }

  function renderSounds(sounds) {
    options.replaceChildren();
    for (const [group, title] of [['server', 'Do servidor'], ['default', 'Padrão do Discord']]) {
      const entries = sounds.filter(sound => (sound.group ?? 'server') === group);
      if (!entries.length) continue;
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      const grid = document.createElement('div');
      grid.className = 'deck-picker-options';
      for (const { id, name, emoji, emojiId } of entries) {
        const button = document.createElement('button');
        button.type = 'button';
        const glyph = document.createElement('span');
        glyph.setAttribute('aria-hidden', 'true');
        if (emoji) glyph.textContent = emoji;
        else glyph.innerHTML = shortcutIcon('soundpadFirst');
        if (/^\d{17,20}$/.test(emojiId ?? '')) {
          const image = document.createElement('img');
          image.alt = '';
          image.addEventListener('load', () => glyph.replaceChildren(image), { once: true });
          image.src = `https://cdn.discordapp.com/emojis/${emojiId}.webp?size=64`;
        }
        button.append(glyph, name);
        button.addEventListener('click', () => request('discord-native-sound', 'Enviando som…', { soundId: id }, name));
        grid.append(button);
      }
      section.append(heading, grid);
      options.append(section);
    }
    updateControls();
  }

  leave.addEventListener('click', () => request('discord-native-leave', 'Desconectando…'));
  dialog.addEventListener('close', () => { if (!dialog.open) pending = undefined; });
  bus.addEventListener('status', ({ detail }) => {
    if (detail !== 'offline' || !dialog.open) return;
    pending = undefined;
    connected = false;
    options.replaceChildren();
    status.textContent = 'Conexão com o PC interrompida. Reabra a lista para tentar novamente.';
    updateControls();
  });
  bus.addEventListener('action_result', ({ detail }) => {
    if (!pending || !dialog.open || detail.id !== pending.action || detail.requestId !== pending.id) return;
    const { action, name } = pending;
    pending = undefined;
    if (!detail.ok) {
      status.textContent = detail.message;
    } else if (action === 'list-discord-native-sounds') {
      const inventory = detail.message;
      channel.textContent = inventory.channel || 'Entre em um canal de voz do servidor';
      connected = inventory.connected === true;
      status.textContent = inventory.partial ? 'O Discord retornou apenas parte dos sons.' :
        inventory.sounds.length ? '' : 'Nenhum som disponível.';
      renderSounds(inventory.sounds);
    } else {
      connected = action === 'discord-native-sound';
      if (connected && detail.message?.channel) channel.textContent = detail.message.channel;
      status.textContent = connected ? name + ' · Enviado ao Discord' : detail.message;
    }
    updateControls();
  });

  return () => {
    channel.textContent = '';
    options.replaceChildren();
    connected = false;
    dialog.showModal();
    request('list-discord-native-sounds', 'Buscando os sons do servidor…');
  };
}

function createSplitPicker(dialog) {
  const form = dialog.querySelector('form');
  const { first, second, direction } = form.elements;
  const monitorsField = form.querySelector('.split-monitors');
  const monitorChoices = monitorsField.querySelector('.split-choices');
  const singleScreen = form.querySelector('.split-screen');
  const preview = dialog.querySelector('.split-preview');
  const status = dialog.querySelector('.split-status');
  const apply = form.querySelector('[value="apply"]');
  const refresh = form.querySelector('[data-split-refresh]');
  const swap = form.querySelector('.split-swap');
  let monitors = [];
  let pending;
  let feedback;

  function updatePreview() {
    const stacked = direction.value === 'stacked';
    const screen = selectedMonitor();
    preview.dataset.direction = direction.value;
    preview.toggleAttribute('data-portrait', Boolean(screen && screen.height > screen.width));
    preview.style.setProperty('--screen-ratio', screen ? screen.width / screen.height : 16 / 9);
    dialog.querySelector('[data-split-first]').textContent = stacked ? 'Em cima' : 'Esquerda';
    dialog.querySelector('[data-split-second]').textContent = stacked ? 'Embaixo' : 'Direita';
    for (const select of [first, second]) {
      select.previousElementSibling.textContent = select.selectedOptions[0]?.textContent ?? 'Escolher janela';
    }
  }

  function selectedMonitor() {
    return monitors.length === 1 ? monitors[0] : monitors.find(({ id }) => id === form.elements.monitor?.value);
  }

  function suggestDirection() {
    const monitor = selectedMonitor();
    direction.value = monitor && monitor.height > monitor.width ? 'stacked' : 'side-by-side';
  }

  function updateControls() {
    refresh.disabled = Boolean(pending);
    swap.disabled = Boolean(pending) || !first.value || !second.value || first.value === second.value;
    apply.disabled = swap.disabled || !selectedMonitor();
    for (const [select, other] of [[first, second], [second, first]]) {
      for (const option of select.options) option.disabled = Boolean(option.value && option.value === other.value);
    }
  }

  function request(id, params, message) {
    pending = ++nextRequestId;
    status.textContent = message;
    if (!send({ type: 'action', id, params, requestId: pending })) {
      pending = undefined;
      status.textContent = 'PC desconectado.';
    }
    updateControls();
  }

  function load() {
    request('list-split-windows', undefined, 'Buscando monitores e janelas abertas…');
  }

  function setOptions(select, entries, placeholder) {
    const previous = select.value;
    select.replaceChildren(...(placeholder ? [new Option(placeholder, '')] : []),
      ...entries.map(({ label, id }) => new Option(label, id)));
    if (entries.some(({ id }) => id === previous)) select.value = previous;
  }

  form.addEventListener('change', (event) => {
    if (event.target.name === 'monitor') suggestDirection();
    updatePreview();
    updateControls();
  });
  swap.addEventListener('click', () => {
    const previous = first.value;
    first.value = second.value;
    second.value = previous;
    updatePreview();
    updateControls();
  });
  refresh.addEventListener('click', load);
  form.querySelector('[data-split-cancel]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (apply.disabled) return;
    const params = Object.fromEntries(new FormData(form));
    request('split-windows', { ...params, monitor: selectedMonitor().id, percent: 50 }, 'Organizando janelas…');
  });
  dialog.addEventListener('close', () => { pending = undefined; });
  bus.addEventListener('status', ({ detail }) => {
    if (detail !== 'offline' || !dialog.open || pending === undefined) return;
    pending = undefined;
    status.textContent = 'Conexão interrompida. Atualize a lista para tentar novamente.';
    updateControls();
  });
  bus.addEventListener('action_result', ({ detail }) => {
    if (!dialog.open || pending === undefined || detail.requestId !== pending) return;
    pending = undefined;
    if (!detail.ok) {
      status.textContent = detail.message;
    } else if (detail.id === 'split-windows') {
      dialog.close();
      feedback(true, detail.message);
    } else {
      const previousMonitor = selectedMonitor()?.id;
      monitors = [...detail.message.monitors].sort((a, b) => Number(b.primary) - Number(a.primary));
      const active = monitors.some(({ id }) => id === previousMonitor) ? previousMonitor : monitors[0]?.id;
      monitorsField.hidden = monitors.length < 2;
      singleScreen.hidden = monitors.length !== 1;
      if (monitors.length === 1) {
        singleScreen.textContent = `Monitor conectado · ${monitors[0].width} × ${monitors[0].height}`;
      }
      monitorChoices.replaceChildren(...monitors.map((item, index) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'monitor';
        input.value = item.id;
        input.checked = item.id === active;
        const glyph = document.createElement('span');
        glyph.className = 'split-glyph';
        glyph.toggleAttribute('data-vertical', item.height > item.width);
        glyph.setAttribute('aria-hidden', 'true');
        label.append(input, glyph, item.primary ? 'Principal' : 'Monitor ' + (index + 1));
        return label;
      }));
      if (active !== previousMonitor) suggestDirection();
      const windows = detail.message.windows.map(({ id, title }) => ({ id, label: title }));
      for (const select of [first, second]) setOptions(select, windows, 'Escolher janela');
      status.textContent = windows.length < 2 ? 'Abra pelo menos duas janelas no Windows e atualize a lista.' : '';
    }
    updatePreview();
    updateControls();
  });

  updatePreview();
  return (onFeedback) => {
    feedback = onFeedback;
    dialog.showModal();
    load();
  };
}

function send(msg) {
  if (previewMode || ws?.readyState !== 1) return false;
  ws.send(JSON.stringify(msg));
  return true;
}

function connect() {
  const socket = new WebSocket(`ws://${location.host}`);
  ws = socket;
  let lastMessage = Date.now();
  function disconnect() {
    if (ws !== socket) return;
    ws = undefined;
    clearInterval(watchdog);
    socket.close();
    mediaSnapshot = selectedMedia = undefined;
    if (mediaPicker.open) mediaPicker.close();
    emit('status', 'offline');
    setTimeout(connect, 1500);
  }
  const watchdog = setInterval(() => {
    if (Date.now() - lastMessage > 8000) disconnect();
  }, 2500);
  socket.onopen = () => {
    if (ws !== socket) return;
    lastMessage = Date.now();
    emit('status', 'online');
  };
  socket.onclose = disconnect;
  socket.onmessage = (e) => {
    if (ws !== socket) return;
    lastMessage = Date.now();
    const m = JSON.parse(e.data);
    lastPcReply = Date.now();
    if (m.type === 'data' && m.source === 'media') {
      mediaSnapshot = m.payload;
      publishMedia();
    } else emit(m.type, m);
  };
}

// Lê um valor aninhado: get({ram:{percent:40}}, 'ram.percent') -> 40
const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

// Nome amigável do app que está tocando
function appName(id = '') {
  const s = id.toLowerCase();
  if (s.includes('spotify')) return 'Spotify';
  if (s.includes('chrome')) return 'Chrome';
  if (s.includes('msedge')) return 'Edge';
  if (s.includes('firefox')) return 'Firefox';
  if (s.includes('vlc')) return 'VLC';
  return id.split(/[!_.]/)[0] || 'Mídia';
}

const mediaPicker = document.getElementById('media-picker');

function publishMedia() {
  const sessions = mediaSnapshot.sessions ?? [];
  if (Date.now() < followSpotifyUntil) {
    const spotify = sessions.find(({ app, status }) => appName(app) === 'Spotify' && status === 'Playing');
    if (spotify) {
      selectedMedia = spotify.sessionId;
      followSpotifyUntil = 0;
    }
  }
  const session = sessions.find(({ sessionId }) => sessionId === selectedMedia);
  if (!session) selectedMedia = undefined;
  if (sessions.length < 2 && mediaPicker.open) mediaPicker.close();
  emit('data', { source: 'media', payload: { ...(session ?? mediaSnapshot), sessions } });
}

function showMediaPicker() {
  const sessions = mediaSnapshot?.sessions;
  if (!sessions || sessions.length < 2 || mediaPicker.open) return;
  const options = mediaPicker.querySelector('.deck-picker-options');
  const entries = [{ title: 'Automático' }, ...sessions];
  options.replaceChildren(...entries.map(({ sessionId, app, title }) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('aria-pressed', String(sessionId === selectedMedia));
    option.textContent = sessionId === undefined ? title : appName(app);
    if (sessionId !== undefined && title) {
      const description = document.createElement('small');
      description.textContent = title;
      option.append(description);
    }
    option.addEventListener('click', () => {
      if (!mediaSnapshot) return;
      selectedMedia = sessionId;
      mediaPicker.close();
      publishMedia();
    });
    return option;
  }));
  mediaPicker.showModal();
  options.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

function formatMediaTime(seconds) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, '0');
  if (minutes < 60) return `${minutes}:${rest}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}`;
}

function volumeWidget(cfg, el, _playConfig, pageId) {
  const media = pageId === 'midia';
  const action = media ? 'media-volume-set' : 'endpoint-volume-set';
  mountVolumeControl(el, {
    bus, source: media ? 'media' : cfg.source, action, preview: previewMode, rotary: cfg.type === 'volumeDial',
    requestVolume(level, sessionId) {
      const requestId = ++nextRequestId;
      if (send({ type: 'action', id: action, params: { level, sessionId }, requestId })) return requestId;
    },
  });
}

// Registro de tipos de widget: para criar um novo, basta adicionar uma função aqui
const widgets = {
  spotifyPlaylists,
  volumeSlider: volumeWidget,
  volumeDial: volumeWidget,
  quickTimer(cfg, card) {
    card.innerHTML = '<h2>Timer rápido</h2><div class="big" role="timer">00:00</div><div class="timer-controls"><button type="button" data-minutes="5">5 min</button><button type="button" data-minutes="15">15 min</button><button type="button" data-minutes="30">30 min</button><button type="button">Cancelar</button></div><p class="small" role="status"></p>';
    const display = card.querySelector('[role="timer"]');
    const status = card.querySelector('[role="status"]');
    const key = `deskdeck.timer.${card.closest('.page')?.dataset.id ?? cfg.timerPage}.${cfg.position.row}.${cfg.position.column}`;
    if (previewMode) { display.textContent = '05:00'; return; }
    let end = 0;
    let timeout;
    try { end = Number(localStorage.getItem(key)) || 0; } catch {}
    function draw() {
      clearTimeout(timeout);
      const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      display.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
      if (seconds) timeout = setTimeout(draw, 250);
      else if (end) status.textContent = 'Tempo encerrado';
    }
    card.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
      end = button.dataset.minutes ? Date.now() + Number(button.dataset.minutes) * 60_000 : 0;
      try { localStorage.setItem(key, String(end)); } catch {}
      status.textContent = '';
      draw();
    }));
    draw();
  },
  codexLimits(cfg, el) { mountCodexLimits(el, previewMode); },
  batteries(cfg, el) {
    el.innerHTML = '<h2>Baterias</h2><p class="small battery-empty">Aguardando leituras…</p><ul class="battery-devices" hidden></ul>';
    const empty = el.querySelector('.battery-empty');
    const list = el.querySelector('.battery-devices');
    const render = (devices, message = 'Nenhum periférico enviou a bateria.') => {
      empty.hidden = devices.length > 0;
      empty.textContent = message;
      list.hidden = devices.length === 0;
      list.replaceChildren(...devices.map((device) => {
        const item = document.createElement('li');
        const icon = device.kind === 'mouse' ? 'mouse' : 'controller';
        const hasPercent = Number.isFinite(device.percent);
        const low = !device.charging && ((hasPercent && device.percent <= 20) || ['Baixa', 'Vazia'].includes(device.level));
        const warning = low ? `<span role="img" aria-label="Bateria baixa">${shortcutIcon('batteryLow', 'battery-low-icon')}</span>` : '';
        item.innerHTML = `${shortcutIcon(icon, 'battery-device-icon')}<span class="battery-device-name"></span><span class="battery-reading">${warning}<strong></strong></span>`;
        item.querySelector('.battery-device-name').textContent = device.name;
        item.querySelector('strong').textContent = device.charging ? 'Carregando' :
          hasPercent ? `${device.percent}%` : device.level;
        item.toggleAttribute('data-low', low);
        return item;
      }));
    };
    bus.addEventListener('data', ({ detail }) => {
      if (detail.source === cfg.source) render(detail.payload.devices);
    });
    bus.addEventListener('status', ({ detail }) => {
      if (detail === 'offline') render([], 'PC desconectado.');
    });
  },
  clock(cfg, el) {
    el.innerHTML = '<p class="connection offline"><span>PC desconectado</span><span class="connection-transport" hidden></span></p><div class="clock-face"><div class="big">--:--</div><span class="clock-seconds"></span></div><p class="small clock-date"></p><div class="clock-weather"></div>';
    const big = el.querySelector('.big');
    const seconds = el.querySelector('.clock-seconds');
    weather(el.querySelector('.clock-weather'), previewMode, bus);
    const connection = el.querySelector('.connection');
    const [pcName, transport] = connection.children;
    const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
    const [transportIcon, transportLabel] = /Android/i.test(navigator.userAgent)
      ? local ? ['connectionUsb', 'Conexão USB'] : ['connectionWifi', 'Conexão Wi-Fi']
      : local ? ['desktop', 'Conexão local'] : ['connectionLan', 'Conexão pela rede local'];
    transport.innerHTML = shortcutIcon(transportIcon, 'connection-glyph');
    transport.setAttribute('role', 'img');
    transport.setAttribute('aria-label', transportLabel);
    transport.title = transportLabel;
    let hostname = '';
    const date = el.querySelector('.clock-date');
    const format = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });
    bus.addEventListener('status', (e) => {
      connection.className = `connection ${e.detail}`;
      transport.hidden = previewMode || e.detail !== 'online';
      pcName.textContent = e.detail === 'online' ? (hostname ? `PC - ${hostname}` : 'PC conectado') : 'PC desconectado';
      if (e.detail === 'offline' && lastPcReply) pcName.textContent += ' · Última resposta ' + new Date(lastPcReply).toLocaleTimeString('pt-BR');
    });
    bus.addEventListener('data', (e) => {
      if (e.detail.source !== cfg.source) return;
      if (e.detail.payload.hostname && hostname !== e.detail.payload.hostname) {
        hostname = e.detail.payload.hostname;
        pcName.textContent = `PC - ${hostname}`;
      }
      big.textContent = e.detail.payload.time.slice(0, 5);
      seconds.textContent = e.detail.payload.time.slice(6, 8);
      date.textContent = format.format(new Date());
    });
  },
  meter(cfg, el) {
    el.dataset.metric = cfg.value;
    el.innerHTML = `<div class="meter-heading"><h2>${cfg.label}</h2>${cfg.technology ? '<span class="meter-technology small" hidden></span>' : ''}</div>
      <div class="meter-reading"><div class="big"><span class="meter-value">—</span><span class="meter-unit" hidden>${cfg.unit ?? '%'}</span></div>${cfg.temperature ? '<span class="meter-temperature" title="Temperatura indisponível">— °C</span>' : ''}</div>
      ${cfg.hardware ? '<div class="meter-hardware small" hidden></div>' : ''}
      <div class="meter-detail small" hidden></div>`;
    if (cfg.display === 'bar') {
      el.insertAdjacentHTML('beforeend', '<div class="bar"><div class="fill"></div></div>');
    } else {
      el.insertAdjacentHTML('beforeend', `<canvas class="history-chart" aria-label="Histórico de 60 segundos de ${cfg.label}"></canvas>`);
    }
    const fill = el.querySelector('.fill');
    const value = el.querySelector('.meter-value');
    const unit = el.querySelector('.meter-unit');
    const sample = fill ? null : historyChart(el.querySelector('canvas'), { dynamicScale: cfg.dynamicScale, signal: previewRender?.signal });
    const small = el.querySelector('.meter-detail');
    const hardware = el.querySelector('.meter-hardware');
    const technology = el.querySelector('.meter-technology');
    const temperature = el.querySelector('.meter-temperature');
    bus.addEventListener('data', (e) => {
      if (e.detail.source !== cfg.source) return;
      const p = e.detail.payload;
      const v = get(p, cfg.value);
      const reading = cfg.reading ? get(p, cfg.reading) : v;
      value.textContent = Number.isFinite(reading) ? reading.toLocaleString('pt-BR') : '—';
      unit.hidden = !Number.isFinite(reading);
      if (hardware) {
        const model = get(p, cfg.hardware);
        hardware.hidden = !model;
        hardware.title = model ?? '';
        hardware.textContent = model?.replace(/\((R|TM)\)/gi, '').replace(/^\d+(st|nd|rd|th) Gen\s+|\s+@.*$/gi, '') ?? '';
      }
      if (technology) {
        const type = get(p, cfg.technology);
        technology.hidden = !type;
        technology.textContent = type ?? '';
      }
      if (temperature) {
        const celsius = p[cfg.temperature];
        temperature.textContent = Number.isFinite(celsius) ? `${Math.round(celsius)} °C` : '— °C';
        temperature.title = Number.isFinite(celsius) ? `Temperatura da ${cfg.label}` : 'Temperatura indisponível';
      }
      if (fill) fill.style.width = `${v ?? 0}%`;
      sample?.(v);
      if (cfg.detail) {
        const detail = cfg.detail.replace(/\{([\w.]+)\}/g, (_, k) => {
          const field = get(p, k);
          return typeof field === 'number' ? field.toLocaleString('pt-BR') : field ?? '—';
        });
        small.hidden = detail.includes('—');
        small.textContent = detail;
      }
    });
  },
  storage(cfg, el) {
    el.innerHTML = '<div class="meter-heading"><h2>Espaço em disco</h2></div><div class="storage-volumes">—</div>';
    const list = el.querySelector('.storage-volumes');
    const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
    let lastSnapshot;
    bus.addEventListener('data', (e) => {
      if (e.detail.source !== cfg.source) return;
      const volumes = e.detail.payload.volumes ?? [];
      const snapshot = JSON.stringify(volumes);
      if (snapshot === lastSnapshot) return;
      lastSnapshot = snapshot;
      list.replaceChildren(...volumes.map(({ drive, freeGB, totalGB }) => {
        const row = document.createElement('p');
        row.textContent = `${drive}  ${format.format(freeGB)} GB livres de ${format.format(totalGB)} GB`;
        return row;
      }));
      if (!volumes.length) list.textContent = '—';
    });
  },
  network(cfg, el) {
    el.innerHTML = '<div class="meter-heading"><h2>Rede</h2></div><div class="meter-reading network-rates"><p aria-label="Download">↓ <span>—</span><small class="meter-unit"></small></p><p aria-label="Upload">↑ <span>—</span><small class="meter-unit"></small></p></div><canvas class="history-chart" aria-label="Histórico de 60 segundos: download em linha contínua e upload em linha tracejada"></canvas>';
    const sample = historyChart(el.querySelector('canvas'), { dynamicScale: true, signal: previewRender?.signal });
    const [down, up] = el.querySelectorAll('.network-rates span');
    const [downUnit, upUnit] = el.querySelectorAll('.network-rates .meter-unit');
    const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
    function renderRate(rate, value, unit) {
      if (!Number.isFinite(rate)) {
        value.textContent = '—';
        unit.textContent = '';
        return;
      }
      const scale = rate >= 1000 ? 1000 : rate >= 1 ? 1 : 0.001;
      value.textContent = format.format(rate / scale);
      unit.textContent = scale === 1000 ? 'Gb/s' : scale === 1 ? 'Mb/s' : 'kb/s';
    }
    bus.addEventListener('data', (e) => {
      if (e.detail.source !== cfg.source) return;
      const network = e.detail.payload.network;
      sample(network?.down, network?.up);
      renderRate(network?.down, down, downUnit);
      renderRate(network?.up, up, upUnit);
    });
  },
  button(cfg, el, _playConfig, pageId) {
    const action = pageId === 'midia' && cfg.action === 'volume' && ['up', 'down'].includes(cfg.params?.key)
      ? 'media-volume' : cfg.action;
    el.classList.add('btn');
    el.dataset.themeRole = buttonThemeRole(cfg);
    if (cfg.icon) el.dataset.mediaControl = cfg.params.key;
    if (cfg.logo) el.dataset.app = cfg.params.app;
    if (cfg.logo && cfg.logoOnly) {
      el.dataset.logoOnly = '';
      el.setAttribute('aria-label', cfg.label);
    }
    if (cfg.shortcutIcon) el.dataset.shortcutIcon = cfg.shortcutIcon;
    const appearance = cfg.appearance;
    const icon = appearance?.icon ?? cfg.shortcutIcon;
    if (appearance) {
      el.dataset.buttonLabel = appearance.label;
      if (appearance.label === 'none') el.setAttribute('aria-label', cfg.label);
      if (appearance.color !== 'default') {
        el.dataset.customAccent = '';
        el.style.setProperty('--button-custom-accent', BUTTON_ACCENTS[appearance.color]);
      }
      if (appearance.iconSize !== DEFAULT_BUTTON_ICON_SIZE) {
        el.style.setProperty('--button-icon-size', `${appearance.iconSize}px`);
      }
    }
    el.innerHTML = `
      ${cfg.icon ? `<span class="media-icon" aria-hidden="true">${shortcutIcon(cfg.icon, 'media-glyph')}</span>` : ''}
      ${cfg.logo && (!icon || icon === APP_ORIGINAL_ICON) ? `<img class="app-logo" src="${cfg.logo}" alt="">` : ''}
      ${icon && icon !== APP_ORIGINAL_ICON ? shortcutIcon(icon) : ''}
      <span class="btn-label"></span>
      <span class="small">${action === 'media-volume' ? 'Volume da mídia' : cfg.hint ?? (cfg.icon || cfg.logo || cfg.shortcutIcon ? '' : 'toque para usar')}</span>`;
    el.querySelector('.btn-label').textContent = cfg.label;
    const small = el.querySelector('.small');
    if (cfg.action === 'media' && cfg.params.key === 'playpause') {
      const icon = el.querySelector('.media-icon');
      const label = el.querySelector('.btn-label');
      bus.addEventListener('data', ({ detail }) => {
        if (detail.source !== 'media') return;
        const playing = detail.payload.status === 'Playing';
        const nextLabel = playing ? 'Pausar' : 'Reproduzir';
        if (label.textContent === nextLabel) return;
        icon.innerHTML = shortcutIcon(playing ? 'pause' : 'play', 'media-glyph');
        label.textContent = nextLabel;
      });
    }
    if (cfg.muteSource) {
      bus.addEventListener('data', ({ detail }) => {
        if (detail.source !== 'audio') return;
        const muted = detail.payload[cfg.muteSource];
        if (typeof muted === 'boolean') {
          el.dataset.muted = String(muted);
          el.setAttribute('aria-pressed', String(muted));
        } else {
          delete el.dataset.muted;
          el.removeAttribute('aria-pressed');
        }
      });
    }
    if (cfg.action === 'night-light') {
      const showNightLight = (enabled) => {
        if (typeof enabled === 'boolean') {
          el.dataset.nightLight = enabled ? 'on' : 'off';
          el.setAttribute('aria-pressed', String(enabled));
        } else {
          delete el.dataset.nightLight;
          el.removeAttribute('aria-pressed');
        }
      };
      bus.addEventListener('data', ({ detail }) => {
        if (detail.source === 'night-light') showNightLight(detail.payload.enabled);
      });
      bus.addEventListener('status', ({ detail }) => {
        if (detail === 'offline') showNightLight(null);
      });
    }
    if (previewMode) return;
    let waitingFor;
    let feedbackTimer;
    let messageTimer;
    const idleHint = small.textContent;
    const hasVisualFeedback = Boolean(cfg.logo || cfg.shortcutIcon || cfg.icon);
    function feedback(ok, message) {
      small.textContent = message;
      if (el.closest('.page')?.dataset.id === 'acoes') {
        clearTimeout(messageTimer);
        messageTimer = setTimeout(() => { small.textContent = idleHint; }, ok ? 3000 : 5000);
      }
      if (!hasVisualFeedback) return;
      clearTimeout(feedbackTimer);
      el.dataset.feedback = ok ? 'success' : 'error';
      feedbackTimer = setTimeout(() => { delete el.dataset.feedback; }, ok ? 650 : 1100);
    }
    function runAction(params) {
      const requestId = ++nextRequestId;
      waitingFor = requestId;
      if (!send({ type: 'action', id: action, params, requestId })) {
        waitingFor = undefined;
        feedback(false, 'PC desconectado');
        return;
      }
      navigator.vibrate?.(15);
    }
    el.addEventListener('click', () => {
      if (action === 'shutdown-pc') {
        if (waitingFor !== undefined) return;
        const dialog = document.getElementById('shutdown-confirm');
        dialog.returnValue = '';
        dialog.addEventListener('close', () => {
          if (dialog.returnValue === 'shutdown') runAction({ confirmed: true });
        }, { once: true });
        dialog.showModal();
        return;
      }
      if (cfg.action === 'split-windows') {
        openSplitPicker(feedback);
        return;
      }
      if (action === 'discord-native-sound') {
        if (!discordSoundPicker) feedback(false, 'Recarregue o painel.');
        else openDiscordSoundPicker();
        return;
      }
      if (cfg.monitor !== 'ask') {
        const params = { ...cfg.params };
        if (cfg.monitor) params.monitor = cfg.monitor;
        if (cfg.action === 'media' && selectedMedia !== undefined) params.sessionId = selectedMedia;
        if (action === 'media-volume') params.sessionId = selectedMedia ?? mediaSnapshot?.sessionId;
        runAction(params);
        return;
      }
      const dialog = document.getElementById('app-monitor');
      dialog.querySelector('h2').textContent = 'Em qual monitor abrir ' + cfg.label + '?';
      dialog.returnValue = '';
      dialog.addEventListener('close', () => {
        const monitor = dialog.returnValue;
        if (monitor === 'primary' || monitor === 'secondary') runAction({ ...cfg.params, monitor });
      }, { once: true });
      dialog.showModal();
    });
    bus.addEventListener('status', ({ detail }) => {
      if (detail === 'offline' && waitingFor !== undefined) {
        waitingFor = undefined;
        feedback(false, 'Conexão interrompida');
      }
    });
    bus.addEventListener('action_result', ({ detail }) => {
      if (detail.id !== action) return;
      if (waitingFor !== undefined && detail.requestId === waitingFor) {
        waitingFor = undefined;
        feedback(detail.ok, detail.message);
      } else if (action === 'media-volume' && detail.ok && waitingFor === undefined) {
        small.textContent = detail.message;
      }
    });
  },
  status(cfg, el) {
    el.innerHTML = '<h2>Conexão</h2><div class="big offline">offline</div>';
    const big = el.querySelector('.big');
    bus.addEventListener('status', (e) => {
      big.textContent = e.detail;
      big.className = `big ${e.detail}`;
    });
  },
  nowplaying(cfg, el, playConfig) {
    el.classList.add('wide', 'np');
    el.innerHTML = `
      <div class="np-art" data-placeholder>
        <img alt="" hidden>
        <svg class="np-note" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <circle cx="24" cy="24" r="19" opacity=".22"/>
          <path d="M12 24v0m4-4v8m4-13v18m4-23v28m4-19v10m4-13v16m4-8v0"/>
        </svg>
      </div>
      <div class="np-info">
        <h2>Tocando agora</h2>
        <div class="np-title">Nada tocando</div>
        <div class="np-artist" hidden></div>
        <div class="bar" hidden><div class="fill"></div></div>
        <div class="np-times" role="group" aria-label="Tempo decorrido e tempo restante" hidden>
          <span title="Tempo decorrido"></span><span title="Tempo restante"></span>
        </div>
      </div>`;
    const q = (s) => el.querySelector(s);
    const img = q('img'), note = q('.np-note'), head = q('h2'), art = q('.np-art');
    const title = q('.np-title'), artist = q('.np-artist'), fill = q('.fill');
    const times = q('.np-times');
    const [elapsedTime, remainingTime] = times.children;
    const page = () => el.closest('.page');
    const sourcePicker = document.createElement('button');
    sourcePicker.type = 'button';
    sourcePicker.className = 'np-source-picker';
    sourcePicker.setAttribute('aria-haspopup', 'dialog');
    sourcePicker.setAttribute('aria-controls', 'media-picker');
    sourcePicker.hidden = true;
    sourcePicker.innerHTML = '<span></span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
    sourcePicker.addEventListener('click', showMediaPicker);
    const sourceName = sourcePicker.querySelector('span');
    if (playConfig) {
      head.classList.add('np-source');
      sourcePicker.classList.add('np-source');
      el.prepend(head);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'np-exhibit-toggle';
      toggle.setAttribute('aria-label', 'Abrir modo exposição');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path data-exhibit-open d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>
        <path data-exhibit-close d="m6 6 12 12M18 6 6 18" hidden/>
      </svg>`;
      const openIcon = toggle.querySelector('[data-exhibit-open]');
      const closeIcon = toggle.querySelector('[data-exhibit-close]');
      head.after(toggle);
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'np-exhibit-play';
      widgets.button(playConfig, play);
      times.after(play);
      function setExhibit(active) {
        page().toggleAttribute('data-media-exhibit', active);
        toggle.setAttribute('aria-expanded', String(active));
        toggle.setAttribute('aria-label', active ? 'Sair do modo exposição' : 'Abrir modo exposição');
        openIcon.toggleAttribute('hidden', active);
        closeIcon.toggleAttribute('hidden', !active);
      }
      toggle.addEventListener('click', () => setExhibit(!page().hasAttribute('data-media-exhibit')));
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && page().hasAttribute('data-media-exhibit')) {
          setExhibit(false);
          toggle.focus({ preventScroll: true });
        }
      });
    }
    head.after(sourcePicker);
    let state = null, stamp = 0, shownArt = -1, retryArtAt = 0;
    const clearArt = () => {
      img.hidden = true;
      note.removeAttribute('hidden');
      art.dataset.placeholder = '';
      el.style.removeProperty('--media-art');
    };
    img.addEventListener('load', () => {
      if (!img.hidden) {
        note.setAttribute('hidden', '');
        delete art.dataset.placeholder;
        el.style.setProperty('--media-art', `url("${img.src}")`);
        if (playConfig) {
          const accent = coverAccent(img);
          if (accent) page().style.setProperty('--cover-accent', accent);
          else page().style.removeProperty('--cover-accent');
          if (!reduceMotion.matches) img.animate([{ opacity: .42 }, { opacity: 1 }], { duration: 240 });
        }
      }
    });
    img.addEventListener('error', () => {
      clearArt();
      if (playConfig) page().style.removeProperty('--cover-accent');
      retryArtAt = Date.now() + 4000;
    });

    // Barra de progresso: avança sozinha entre uma leitura e outra
    const drawBar = () => {
      const hasDuration = state?.status !== 'none' && Number.isFinite(state?.duration) &&
        state.duration > 0 && Number.isFinite(state.position);
      times.hidden = !hasDuration;
      fill.parentElement.hidden = !hasDuration;
      if (!hasDuration) { fill.style.width = '0%'; return; }
      const elapsed = state.status === 'Playing' ? (Date.now() - stamp) / 1000 : 0;
      const pos = Math.max(0, Math.min(state.duration, state.position + elapsed));
      fill.style.width = `${(pos / state.duration) * 100}%`;
      elapsedTime.textContent = formatMediaTime(pos);
      remainingTime.textContent = `−${formatMediaTime(Math.ceil(state.duration - pos))}`;
    };

    bus.addEventListener('data', (e) => {
      if (e.detail.source !== cfg.source) return;
      const incoming = e.detail.payload;
      if (!incoming.sampledAt || incoming.sampledAt !== state?.sampledAt) stamp = Date.now();
      state = incoming;
      const label = state.status === 'none' ? '' : appName(state.app);
      page().dataset.mediaSource = label.toLowerCase();

      if (state.status === 'none') {
        head.textContent = 'Tocando agora';
        title.textContent = 'Nada tocando';
        artist.hidden = true;
      } else {
        head.textContent = state.status === 'Playing' ? label : `${label} · pausado`;
        title.textContent = state.title || 'Sem título';
        artist.textContent = [state.artist, state.album].filter(Boolean).join(' · ');
        artist.hidden = !artist.textContent;
      }
      const canChooseSource = !previewMode && (state.sessions?.length ?? 0) > 1;
      head.hidden = canChooseSource;
      sourcePicker.hidden = !canChooseSource;
      sourceName.textContent = head.textContent;
      sourcePicker.setAttribute('aria-label', `Escolher fonte de mídia. ${head.textContent}`);
      if (!label || !state.hasArt) {
        clearArt();
        if (playConfig) page().style.removeProperty('--cover-accent');
        shownArt = -1;
        retryArtAt = 0;
      } else if (state.artVersion !== shownArt || (retryArtAt && Date.now() >= retryArtAt)) {
        clearArt();
        img.hidden = false;
        img.src = `/api/media/art?v=${state.artVersion}&t=${Date.now()}`;
        shownArt = state.artVersion;
        retryArtAt = 0;
      }
      drawBar();
    });
    if (!previewMode) setInterval(drawBar, 500);
  },
};

// ---------- Páginas com swipe ----------
const pagesEl = document.getElementById('pages');
const dotsEl = document.getElementById('dots');
const pagePicker = document.getElementById('page-picker');
let current = 0;
let activePages = resolveLayout(DEFAULT_LAYOUT);
let layoutRevision;
const playlistActivators = new Map();
const startUrl = new URL(location.href);
let spotifyResult = startUrl.searchParams.get('spotify');
if (spotifyResult) {
  startUrl.searchParams.delete('spotify');
  history.replaceState(null, '', startUrl);
}

function bindButtonsGrid(pageEl, page, mediaConsole) {
  const post = (type, data) => window.parent.postMessage({ type, page: page.id, ...data }, location.origin);
  const buttons = [...pageEl.querySelectorAll('[data-editor-button]')];
  let dragged;
  for (const button of buttons) {
    const index = Number(button.dataset.editorButton);
    button.draggable = true;
    button.addEventListener('dragstart', (event) => {
      dragged = index;
      event.dataTransfer.setData('text/plain', String(index));
      event.dataTransfer.effectAllowed = 'move';
    });
    button.addEventListener('dragend', () => { dragged = undefined; });
  }
  pageEl.addEventListener('keydown', (event) => {
    const button = event.target.closest('[data-editor-button], .preview-add-slot');
    if (!button) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      post('buttons-history', { offset: event.key.toLowerCase() === 'y' || event.shiftKey ? 1 : -1 });
      return;
    }
    if (event.key === 'Enter' && button.hasAttribute('data-editor-button')) {
      event.preventDefault();
      if (!event.repeat) post('select-preview-button', { index: Number(button.dataset.editorButton) });
      return;
    }
    const positions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (event.key === 'Delete' && button.hasAttribute('data-editor-button')) {
      event.preventDefault();
      post('remove-preview-button', { index: Number(button.dataset.editorButton) });
    }
    if (!positions[event.key]) return;
    event.preventDefault();
    event.stopPropagation();
    const [dx, dy] = positions[event.key];
    const origin = button.getBoundingClientRect();
    const targets = [...pageEl.querySelectorAll('[data-editor-button], .preview-add-slot')].flatMap((element) => {
      if (element === button) return [];
      const rect = element.getBoundingClientRect();
      const x = rect.x + rect.width / 2 - origin.x - origin.width / 2;
      const y = rect.y + rect.height / 2 - origin.y - origin.height / 2;
      const forward = x * dx + y * dy;
      return forward > 1 ? [{ element, score: forward + Math.abs(x * dy - y * dx) * 3 }] : [];
    });
    targets.sort((a, b) => a.score - b.score)[0]?.element.focus();
  });
  pageEl.addEventListener('dragover', (event) => {
    if (dragged !== undefined) event.preventDefault();
  });
  pageEl.addEventListener('drop', (event) => {
    if (dragged === undefined) return;
    event.preventDefault();
    const css = getComputedStyle(pageEl);
    const rect = pageEl.getBoundingClientRect();
    function trackAt(offset, tracks, gap) {
      const sizes = tracks.split(' ').map(parseFloat);
      for (const [index, size] of sizes.entries()) {
        if (offset < size + gap / 2) return index + 1;
        offset -= size + gap;
      }
      return sizes.length;
    }
    const column = trackAt(event.clientX - rect.left - parseFloat(css.paddingLeft), css.gridTemplateColumns, parseFloat(css.columnGap));
    const row = trackAt(event.clientY - rect.top - parseFloat(css.paddingTop), css.gridTemplateRows, parseFloat(css.rowGap));
    post('move-preview-button', { index: dragged, row, column, columns: page.cols, rows: page.screenRows });
    dragged = undefined;
  });
  const touchObserver = new ResizeObserver(() => {
    let small = 0;
    for (const button of buttons) {
      const undersized = button.offsetWidth < 48 || button.offsetHeight < 48;
      button.toggleAttribute('data-small-touch', undersized);
      if (undersized) small++;
    }
    post('preview-touch-size', { small });
  });
  if (!buttons.length) post('preview-touch-size', { small: 0 });
  for (const button of buttons) touchObserver.observe(button);
  previewRender?.signal.addEventListener('abort', () => touchObserver.disconnect(), { once: true });

  if (mediaConsole) return;
  const occupied = page.widgets.map(({ position }) => position);
  const free = (row, column) => !occupied.some((slot) =>
    row >= slot.row && row < slot.row + slot.height && column >= slot.column && column < slot.column + slot.width);
  for (let row = 1; row <= page.screenRows; row++) {
    for (let column = 1; column <= page.cols; column++) {
      if (!free(row, column)) continue;
      let width = 1;
      while (column + width <= page.cols && free(row, column + width)) width++;
      let height = 1;
      while (row + height <= page.screenRows && Array.from({ length: width }, (_, i) => column + i)
        .every((x) => free(row + height, x))) height++;
      occupied.push({ row, column, width, height });
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'preview-add-slot';
      slot.textContent = '+';
      slot.setAttribute('aria-label', `Adicionar botão na linha ${row}, coluna ${column}`);
      slot.style.gridArea = `${row} / ${column} / span ${height} / span ${width}`;
      slot.addEventListener('click', () => post('add-preview-button', { row, column, columns: page.cols, rows: page.screenRows }));
      pageEl.append(slot);
    }
  }
}

function renderPages() {
  activePages.forEach((page, i) => {
    const pageEl = document.createElement('div');
    pageEl.className = 'page';
    pageEl.dataset.id = page.id;
    if (page.preset) pageEl.dataset.preset = '';
    if (page.playlistBelow) pageEl.dataset.playlistBelow = '';
    pageEl.style.setProperty('--screen-rows', page.screenRows);
    pageEl.setAttribute('aria-label', page.title);
    pageEl.setAttribute('role', 'region');
    pageEl.style.setProperty('--columns', page.cols);
    const playConfig = page.id === 'midia' && page.preset
      ? page.widgets.find((widget) => widget.action === 'media' && widget.params.key === 'playpause')
      : undefined;
    let mediaConsole;
    let transport;
    if (playConfig) {
      pageEl.dataset.mediaDeck = '';
      mediaConsole = document.createElement('section');
      mediaConsole.className = 'card media-console';
      mediaConsole.setAttribute('aria-label', 'Controles de mídia');
      mediaConsole.innerHTML = '<h2>Controles</h2><div class="media-transport"></div>';
      transport = mediaConsole.lastElementChild;
    }
    for (const cfg of page.widgets) {
      const el = document.createElement(cfg.type === 'button' ? 'button' : 'section');
      el.className = 'card';
      el.dataset.widget = cfg.type;
      el.style.setProperty('--slot-row', `${cfg.position.row} / span ${cfg.position.height}`);
      el.style.setProperty('--slot-column', `${cfg.position.column} / span ${cfg.position.width}`);
      if (previewMode && cfg.type === 'spotifyPlaylists') {
        el.innerHTML = `
          <header class="playlist-header">
            <h2>Minhas playlists</h2>
            <img src="/spotify-logo.png" alt="Spotify" width="74">
          </header>
          <p class="small">Exemplos de playlists</p>
          <div class="playlist-list">
            <div class="playlist-item"><span class="playlist-cover" aria-hidden="true"></span>Para trabalhar</div>
            <div class="playlist-item"><span class="playlist-cover" aria-hidden="true"></span>Favoritas</div>
            <div class="playlist-item"><span class="playlist-cover" aria-hidden="true"></span>Fim de semana</div>
          </div>`;
      } else {
        const activate = widgets[cfg.type]?.(cfg, el, playConfig, page.id);
        if (cfg.type === 'spotifyPlaylists') {
          const activates = playlistActivators.get(i) ?? [];
          activates.push(activate);
          playlistActivators.set(i, activates);
        }
      }
      if (buttonsPreview && cfg.type === 'button') {
        el.dataset.editorButton = cfg.editorIndex;
        if (cfg.appearance || cfg.logoOnly) {
          el.dataset.editorPersonalized = '';
          el.setAttribute('aria-label', `${cfg.label} · Personalizado`);
        }
        el.addEventListener('click', () => window.parent.postMessage({
          type: 'select-preview-button', page: page.id, index: cfg.editorIndex,
        }, location.origin));
      }
      if (mediaConsole && cfg.action === 'media') transport.appendChild(el);
      else if (mediaConsole && cfg.type === 'volumeSlider') mediaConsole.appendChild(el);
      else pageEl.appendChild(el);
    }
    if (mediaConsole) pageEl.querySelector('.np').after(mediaConsole);
    if (buttonsPreview && page.id === buttonsPreviewPage) bindButtonsGrid(pageEl, page, mediaConsole);
    pagesEl.appendChild(pageEl);

    const dot = document.createElement('button');
    dot.className = 'dot';
    dot.setAttribute('aria-label', page.title);
    dot.title = page.title;
    dot.addEventListener('click', () => { if (!pagePicker.open) goTo(i); });
    if (!previewMode) bindPageOverview(dot);
    dotsEl.appendChild(dot);
  });
  dotsEl.style.display = activePages.length < 2 ? 'none' : '';
  pagesEl.parentElement.classList.toggle('single-page', activePages.length < 2);
}

function showPageOverview() {
  if (activePages.length < 2 || pagePicker.open) return;
  const options = pagePicker.querySelector('.deck-picker-options');
  options.replaceChildren(...activePages.map((page, index) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.textContent = page.title;
    if (index === current) option.setAttribute('aria-current', 'page');
    option.addEventListener('click', () => {
      pagePicker.close();
      goTo(index, false);
      dotsEl.children[index]?.focus({ preventScroll: true });
    });
    return option;
  }));
  pagePicker.showModal();
  options.querySelector('[aria-current]')?.focus({ preventScroll: true });
}

function bindPageOverview(dot) {
  let press;
  function cancelPress() {
    clearTimeout(press?.timer);
    press = undefined;
  }
  dot.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !dot.hasAttribute('aria-current')) return;
    cancelPress();
    press = { x: event.clientX, y: event.clientY, timer: setTimeout(showPageOverview, 480) };
  });
  dot.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(press.x - event.clientX, press.y - event.clientY) > 10) cancelPress();
  });
  for (const event of ['pointerup', 'pointercancel', 'pointerleave']) dot.addEventListener(event, cancelPress);
  dot.addEventListener('contextmenu', (event) => {
    if (!dot.hasAttribute('aria-current')) return;
    event.preventDefault();
    cancelPress();
    showPageOverview();
  });
  dot.addEventListener('keydown', (event) => {
    if (!dot.hasAttribute('aria-current') || !['ArrowUp', 'ContextMenu'].includes(event.key)) return;
    event.preventDefault();
    showPageOverview();
  });
}

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let scrollTarget = null;
let scrollFrame = 0;
let scrollIdle;

function goTo(i, smooth = true) {
  i = Math.max(0, Math.min(activePages.length - 1, i));
  const target = pagesEl.children[i];
  if (!target) return;
  const left = target.offsetLeft - pagesEl.firstElementChild.offsetLeft;
  if (smooth && !reduceMotion.matches && Math.abs(pagesEl.scrollLeft - left) > 1) {
    scrollTarget = { index: i, left };
    clearTimeout(scrollIdle);
    pagesEl.scrollTo({ left, behavior: 'smooth' });
  } else {
    scrollTarget = null;
    pagesEl.scrollLeft = left;
    if (i !== current) setCurrent(i);
  }
}

function setCurrent(i) {
  current = i;
  [...dotsEl.children].forEach((button, index) => {
    if (index === i) {
      button.setAttribute('aria-current', 'page');
      if (!previewMode) button.setAttribute('aria-description', 'Segure ou pressione seta para cima para ver todas as abas.');
    } else {
      button.removeAttribute('aria-current');
      button.removeAttribute('aria-description');
    }
    pagesEl.children[index].inert = index !== i;
  });
  if (dotsEl.scrollWidth > dotsEl.clientWidth) {
    const dot = dotsEl.children[i].getBoundingClientRect();
    const nav = dotsEl.getBoundingClientRect();
    if (dot.left < nav.left) dotsEl.scrollLeft += dot.left - nav.left;
    else if (dot.right > nav.right) dotsEl.scrollLeft += dot.right - nav.right;
  }
  if (previewMode) return;
  try {
    localStorage.setItem('deskdeck.page', String(i));
    localStorage.setItem('deskdeck.pageId', activePages[i].id);
  } catch {}
  if (playlistActivators.has(i)) {
    for (const activate of playlistActivators.get(i)) activate?.(spotifyResult);
    spotifyResult = null;
  }
}

function syncPage() {
  if (scrollTarget) {
    if (Math.abs(pagesEl.scrollLeft - scrollTarget.left) > 1) return;
    const { index } = scrollTarget;
    scrollTarget = null;
    if (index !== current) setCurrent(index);
    return;
  }
  const i = Math.round(pagesEl.scrollLeft / pagesEl.clientWidth);
  if (i !== current && i >= 0 && i < activePages.length) setCurrent(i);
}

pagesEl.addEventListener('scroll', () => {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    syncPage();
  });
  if (scrollTarget) {
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => { scrollTarget = null; syncPage(); }, 150);
  }
}, { passive: true });
for (const event of ['pointerdown', 'wheel']) {
  pagesEl.addEventListener(event, () => {
    scrollTarget = null;
    clearTimeout(scrollIdle);
  }, { passive: true });
}
window.addEventListener('resize', () => goTo(scrollTarget?.index ?? current, false));
window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  if (document.querySelector('dialog[open]')) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input, textarea, select, [contenteditable]')) return;
  const delta = event.key === 'ArrowRight' ? 1 : -1;
  const next = Math.max(0, Math.min(activePages.length - 1, (scrollTarget?.index ?? current) + delta));
  event.preventDefault();
  const focusNavigation = target && (dotsEl.contains(target) || pagesEl.contains(target));
  goTo(next, false);
  if (focusNavigation) dotsEl.children[next]?.focus({ preventScroll: true });
});

async function start() {
  const use = (snapshot) => {
    if (!snapshot?.revision) return;
    activePages = resolveLayout(snapshot.pages ?? DEFAULT_LAYOUT, snapshot.spotifyPlaylistsEnabled);
    document.body.dataset.deckButtonBorder = normalizeButtonBorder(snapshot.buttonBorder);
    document.body.dataset.deckButtonTheme = normalizeButtonTheme(snapshot.buttonTheme);
    layoutRevision = snapshot.revision;
  };
  try {
    const response = await fetch('/api/layout', { signal: AbortSignal.timeout(1800) });
    if (!response.ok) throw new Error();
    const snapshot = await response.json();
    use(snapshot);
    try { localStorage.setItem('deskdeck.layout', JSON.stringify(snapshot)); } catch {}
  } catch {
    try { use(JSON.parse(localStorage.getItem('deskdeck.layout'))); } catch {}
  }
  renderPages();
  let saved = 0;
  try {
    const id = localStorage.getItem('deskdeck.pageId');
    saved = id ? activePages.findIndex((page) => page.id === id) : Number(localStorage.getItem('deskdeck.page')) || 0;
  } catch {}
  if (spotifyResult && playlistActivators.size) saved = playlistActivators.keys().next().value;
  saved = Math.max(0, Math.min(saved, activePages.length - 1));
  if (saved === current) setCurrent(saved);
  goTo(saved, false);
  bus.addEventListener('layout', ({ detail }) => {
    if (detail.revision !== layoutRevision) location.reload();
  });
  const notice = document.getElementById('connection-notice');
  const noticeTimer = setTimeout(() => { notice.textContent = 'Conectando ao PC…'; }, 800);
  bus.addEventListener('status', ({ detail }) => {
    clearTimeout(noticeTimer);
    notice.textContent = detail === 'offline' ? 'Reconectando ao PC…' : '';
  });
  connect();
}

function showPreview(pages, selected, spotifyPlaylistsEnabled, buttonBorder, buttonTheme) {
  buttonsPreviewPage = selected;
  const focused = buttonsPreview ? document.activeElement?.dataset.editorButton : undefined;
  const previousPage = activePages[current]?.id;
  const resolved = resolveLayout(pages, spotifyPlaylistsEnabled);
  previewRender?.abort();
  previewRender = new AbortController();
  bus = new EventTarget();
  activePages = resolved;
  document.body.dataset.deckButtonBorder = normalizeButtonBorder(buttonBorder);
  document.body.dataset.deckButtonTheme = normalizeButtonTheme(buttonTheme);
  pagesEl.replaceChildren();
  dotsEl.replaceChildren();
  renderPages();
  const index = Math.max(0, activePages.findIndex((page) => page.id === selected));
  goTo(index, false);
  setCurrent(index);
  if (focused !== undefined && previousPage === selected) {
    pagesEl.children[index]?.querySelector(`[data-editor-button="${focused}"]`)?.focus({ preventScroll: true });
  }
  emit('status', previewStatus);
  for (const detail of previewData.values()) emit('data', detail);
}

if (previewMode) {
  showPreview(DEFAULT_LAYOUT);
  connect();
  window.addEventListener('message', ({ source, origin, data }) => {
    if (buttonsPreview && source === window.parent && origin === location.origin && data?.type === 'highlight-preview-button') {
      if (data.page !== buttonsPreviewPage) return;
      for (const button of pagesEl.querySelectorAll('[data-editor-button]')) {
        if (!button.closest('[inert]') && Number(button.dataset.editorButton) === data.index) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      }
    }
    if (source === window.parent && origin === location.origin && data?.type === 'layout-preview') {
      showPreview(data.pages, data.selected, data.spotifyPlaylistsEnabled, data.buttonBorder, data.buttonTheme);
    }
  });
} else start();
