import ping from './ping.js';
import volume, { adjustMediaVolume } from './volume.js';
import screenshot from './screenshot.js';
import media from './media.js';
import shortcut from './shortcut.js';
import launch from './launch.js';
import lock from './lock.js';
import toggleNightLight from './night-light.js';
import { playFirstSound, stopSound } from './soundpad.js';
import { setEndpointVolume, toggleMicrophoneMute } from '../lib/audio-endpoint.js';
import { switchAudioOutput } from '../audio-output.js';
import { openDiscordSoundboard } from '../lib/keys.js';
import customShortcut from './custom-shortcut.js';

export const actions = {
  ping, volume, screenshot, media, shortcut, launch,
  'media-volume': adjustMediaVolume,
  'media-volume-set': ({ level } = {}) => setEndpointVolume(level),
  'microphone-mute': toggleMicrophoneMute,
  'switch-audio-output': switchAudioOutput,
  'lock-pc': lock,
  'night-light': toggleNightLight,
  'soundpad-play-first': playFirstSound,
  'soundpad-stop': stopSound,
  'discord-soundboard': openDiscordSoundboard,
  'custom-shortcut': customShortcut,
};
