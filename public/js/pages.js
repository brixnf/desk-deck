export const PAGES = [
  {
    id: 'sistema',
    title: 'Início',
    widgets: [
      { type: 'clock', source: 'clock' },
      { type: 'meter', label: 'CPU', source: 'system', value: 'cpu', temperature: 'cpuTemperature', hardware: 'cpuModel' },
      { type: 'meter', label: 'GPU', source: 'system', value: 'gpu', temperature: 'gpuTemperature', hardware: 'gpuModel' },
      { type: 'meter', label: 'RAM', source: 'system', value: 'ram.percent', reading: 'ram.usedGB', unit: 'GB', technology: 'ram.technology', detail: 'de {ram.totalGB} GB' },
      { type: 'network', source: 'system' },
    ],
  },
  {
    id: 'acoes',
    title: 'Atalhos',
    widgets: [
      { type: 'button', label: 'Microfone', action: 'microphone-mute', shortcutIcon: 'microphone', muteSource: 'microphone' },
      { type: 'button', label: 'Trocar saídas de áudio', action: 'switch-audio-output', shortcutIcon: 'audioOutput' },
      { type: 'button', label: 'Volume −', action: 'volume', params: { key: 'down', steps: 5 }, shortcutIcon: 'volumeDown' },
      { type: 'button', label: 'Volume +', action: 'volume', params: { key: 'up', steps: 5 }, shortcutIcon: 'volumeUp' },
      { type: 'button', label: 'Captura de tela', action: 'screenshot', shortcutIcon: 'screenshot' },
      { type: 'button', label: 'Dividir telas', action: 'split-windows', shortcutIcon: 'splitWindows' },
      { type: 'button', label: 'Salvar replay', action: 'shortcut', params: { keys: ['ALT', 'F10'] }, shortcutIcon: 'replay' },
      { type: 'button', label: 'Bloquear PC', action: 'lock-pc', shortcutIcon: 'lock' },
      { type: 'button', label: 'Luz noturna', action: 'night-light', shortcutIcon: 'nightLight' },
    ],
  },
  {
    id: 'midia',
    title: 'Mídia',
    cols: 6, // 6 colunas: cada cartão ocupa "span" delas (2 = um terço, 3 = metade)
    widgets: [
      { type: 'nowplaying', source: 'media' },
      { type: 'button', label: 'Anterior', icon: 'previous', action: 'media', params: { key: 'prev' }, span: 2 },
      { type: 'button', label: 'Reproduzir', icon: 'play', action: 'media', params: { key: 'playpause' }, span: 2 },
      { type: 'button', label: 'Próxima', icon: 'next', action: 'media', params: { key: 'next' }, span: 2 },
      { type: 'volumeSlider', label: 'Volume com barra e botões', source: 'audio', span: 6, defaultSize: { span: 6, rows: 3 } },
      { type: 'spotifyPlaylists', wide: true },
    ],
  },
  {
    id: 'apps',
    title: 'Apps',
    widgets: [
      { type: 'button', label: 'Spotify', action: 'launch', params: { app: 'spotify' }, logo: '/app-spotify.svg' },
      { type: 'button', label: 'Discord', action: 'launch', params: { app: 'discord' }, logo: '/app-discord.svg' },
      { type: 'button', label: 'YouTube', action: 'launch', params: { app: 'youtube' }, logo: '/app-youtube.svg' },
      { type: 'button', label: 'Twitch', action: 'launch', params: { app: 'twitch' }, logo: '/app-twitch.svg' },
      { type: 'button', label: 'Crunchyroll', action: 'launch', params: { app: 'crunchyroll' }, logo: '/app-crunchyroll.svg' },
      { type: 'button', label: 'Netflix', action: 'launch', params: { app: 'netflix' }, logo: '/app-netflix.svg' },
      { type: 'button', label: 'SoundCloud', action: 'launch', params: { app: 'soundcloud' }, logo: '/app-soundcloud.svg' },
      { type: 'button', label: 'Disney+', action: 'launch', params: { app: 'disney-plus' }, logo: '/app-disney-plus.svg' },
      { type: 'button', label: 'HBO Max', action: 'launch', params: { app: 'hbo-max' }, logo: '/app-hbo-max.svg' },
      { type: 'button', label: 'Configurações', action: 'launch', params: { app: 'settings' }, logo: '/app-settings.png' },
    ],
  },
  {
    id: 'baterias',
    title: 'Baterias',
    widgets: [
      { type: 'batteries', source: 'batteries', wide: true },
      { type: 'codexLimits', label: 'Limite do Codex', defaultSize: { span: 6, rows: 3 } },
    ],
  },
];
