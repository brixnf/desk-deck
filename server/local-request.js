import { BlockList } from 'node:net';
import { networkInterfaces } from 'node:os';

const hosts = new Set(['127.0.0.1:3000', 'localhost:3000']);
let lan;

export const hasLocalHost = (req) => hosts.has(req.headers.host);
export const hasLocalOrigin = (req) =>
  hasLocalHost(req) && !isLanRequest(req) && req.headers.origin === 'http://' + req.headers.host;

export function enableLan(address, port) {
  const adapter = Object.values(networkInterfaces()).flat().find(item =>
    item?.family === 'IPv4' && !item.internal && item.address === address && item.cidr);
  if (!adapter || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) {
    throw new Error('Informe um IPv4 privado de uma interface conectada deste PC para --lan.');
  }
  const subnet = new BlockList();
  subnet.addSubnet(address, Number(adapter.cidr.split('/')[1]), 'ipv4');
  lan = { address, host: address + ':' + port, subnet };
}

export const isLanRequest = (req) => Boolean(lan && req.socket.localAddress === lan.address);
export const hasPanelHost = (req) => isLanRequest(req)
  ? req.headers.host === lan.host && lan.subnet.check(req.socket.remoteAddress ?? '', 'ipv4')
  : hasLocalHost(req);
export const hasPanelOrigin = (req) =>
  hasPanelHost(req) && req.headers.origin === 'http://' + req.headers.host;
export const lanPanelAddress = () => lan && 'http://' + lan.host;
