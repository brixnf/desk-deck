import clock from './clock.js';
import system from './system.js';
import media from './media.js';
import batteries from './batteries.js';
import { readAudioState } from '../lib/audio-endpoint.js';
import { readNightLight } from '../actions/night-light.js';

const audio = { id: 'audio', intervalMs: 2000, collect: readAudioState };
const nightLight = { id: 'night-light', intervalMs: 2000, collect: readNightLight };

export const providers = [clock, system, media, audio, batteries, nightLight]; // novos providers entram aqui
