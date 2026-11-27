if (window.parent === window && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.error('SW:', e));
}

// Mantém a tela acesa enquanto o painel estiver aberto
let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock.request('screen'); }
  catch (e) { console.warn('WakeLock:', e.message); }
}
if (window.parent === window && 'wakeLock' in navigator) {
  keepAwake();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') keepAwake();
  });
}
