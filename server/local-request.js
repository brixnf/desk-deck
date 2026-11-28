const hosts = new Set(['127.0.0.1:3000', 'localhost:3000']);

export const hasLocalHost = (req) => hosts.has(req.headers.host);
export const hasLocalOrigin = (req) =>
  hasLocalHost(req) && req.headers.origin === 'http://' + req.headers.host;
