import ping from './ping.js';
import volume, { adjustMediaVolume, setMediaVolume } from './volume.js';
import screenshot from './screenshot.js';
import media from './media.js';
import shortcut from './shortcut.js';
import launch, { listSplitWindows, splitWindows } from './launch.js';
import lock from './lock.js';
import shutdown from './shutdown.js';
import toggleNightLight from './night-light.js';
import { playFirstSound, stopSound } from './soundpad.js';
import { setEndpointVolume, toggleMicrophoneMute } from '../lib/audio-endpoint.js';
import { switchAudioOutput } from '../audio-output.js';
import { openDiscordSoundboard } from '../lib/keys.js';
import { leaveNativeVoiceChannel, listNativeSounds, playNativeSound } from './discord-native-soundboard.js';
import customShortcut from './custom-shortcut.js';

export const actions = {
  ping, volume, screenshot, media, launch,
  // Clientes antigos enviam as teclas do widget Área de trabalho.
  shortcut: ({ keys } = {}) => {
    if (!Array.isArray(keys) || keys.length !== 2 || keys[0] !== 'WIN' || keys[1] !== 'D') {
      throw new Error('Use um atalho cadastrado no editor.');
    }
    return shortcut({ keys: ['WIN', 'D'] });
  },
  'split-windows': splitWindows,
  'list-split-windows': listSplitWindows,
  'media-volume': adjustMediaVolume,
  'media-volume-set': setMediaVolume,
  'endpoint-volume-set': ({ level } = {}) => setEndpointVolume(level),
  'microphone-mute': toggleMicrophoneMute,
  'switch-audio-output': switchAudioOutput,
  'lock-pc': lock,
  'shutdown-pc': shutdown,
  'night-light': toggleNightLight,
  'soundpad-play-first': playFirstSound,
  'soundpad-stop': stopSound,
  'discord-soundboard': openDiscordSoundboard,
  'list-discord-native-sounds': listNativeSounds,
  'discord-native-sound': playNativeSound,
  'discord-native-leave': leaveNativeVoiceChannel,
  'custom-shortcut': customShortcut,
};
