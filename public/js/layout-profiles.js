import { CATALOG } from './layout.js';

function item(name, row, column, span, rows) {
  const [key] = [...CATALOG].find(([, { widget }]) =>
    widget.shortcutIcon === name ||
    (widget.action === 'media' ? widget.params.key : widget.action ?? widget.type) === name);
  return { key, span, rows, position: { row, column } };
}

export function createProfilePage(profile, id) {
  const player = item('nowplaying', 1, 1, 6, 6);
  const widgets = profile === 'jogo' ? [
    player,
    item('microphone-mute', 1, 7, 3, 2),
    item('replay', 1, 10, 3, 2),
    item('playpause', 3, 7, 2, 2),
    item('volumeSlider', 3, 9, 4, 2),
    item('batteries', 5, 7, 6, 2),
  ] : [
    player,
    item('prev', 1, 7, 2, 2),
    item('playpause', 1, 9, 2, 2),
    item('next', 1, 11, 2, 2),
    item('volumeSlider', 3, 7, 6, 2),
    item('switch-audio-output', 5, 7, 3, 2),
    item('night-light', 5, 10, 3, 2),
  ];
  return { id, title: profile === 'jogo' ? 'Jogo' : 'Filme', cols: 12, gridRows: 6, widgets };
}
