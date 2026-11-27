import { hostname } from 'node:os';

export default {
  id: 'clock',
  intervalMs: 1000,
  collect() {
    return { time: new Date().toLocaleTimeString('pt-BR'), hostname: hostname() };
  },
};

