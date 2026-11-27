export default async function ping() {
  return `pong! (${new Date().toLocaleTimeString('pt-BR')})`;
}