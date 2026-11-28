const speaker = '<path d="M11 5 6 9H3v6h3l5 4V5Z"/>';
const icons = {
  microphone: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"/><path class="mute-slash" d="m3 3 18 18"/>',
  volumeDown: speaker + '<path d="M15 12h6"/>',
  volumeUp: speaker + '<path d="M15 12h6m-3-3v6"/>',
  mute: speaker + '<path d="m16 9 5 6m0-6-5 6"/>',
  screenshot: '<path d="M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3m12-4v3a1 1 0 0 1-1 1h-3"/><rect x="8" y="9" width="8" height="6" rx="1"/>',
  desktop: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/>',
  splitWindows: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  replay: '<path d="M4 11a8 8 0 1 1 2 6M4 5v6h6m1-2 4 3-4 3z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  nightLight: '<path d="M20.5 15.3A8.8 8.8 0 0 1 8.7 3.5a9 9 0 1 0 11.8 11.8Z"/><path d="M17 3v4m-2-2h4"/><path class="night-light-slash" d="m3 3 18 18"/>',
  audioOutput: speaker + '<path d="M14 9h7m-2-2 2 2-2 2m2 4h-7m2-2-2 2 2 2"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v6"/>',
  batteryLow: '<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 10v4M6 10v4"/>',
  controller: '<path d="M7 7h10c2 0 3 2 4 5l1 3c1 3-1 5-3 3l-3-3H8l-3 3c-2 2-4 0-3-3l1-3c1-3 2-5 4-5Z"/><path d="M8 9v4m-2-2h4m6 0h.01m2 2h.01"/>',
  soundpadFirst: '<path d="M9 18V5l11-2v13M9 9l11-2"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  soundpadStop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  play: '<path d="M8 5v14l11-7Z" fill="currentColor"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  previous: '<path d="M5 5v14m14-14L8 12l11 7Z"/>',
  next: '<path d="M19 5v14M5 5l11 7-11 7Z"/>',
};

export function shortcutIcon(name, className = 'shortcut-icon') {
  return `<svg class="${className}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}
