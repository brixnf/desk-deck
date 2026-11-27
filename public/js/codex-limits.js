const minute = 60_000;
const windows = [
  ['primary', '5 horas'],
  ['secondary', 'Semanal'],
];
const timeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const unavailableMessages = {
  'launch-failed': 'Codex não encontrado neste PC.',
  'auth-required': 'Entre no Codex neste PC.',
  timeout: 'O Codex demorou para responder.',
};

function windowLabel(duration, fallback) {
  if (!duration) return fallback;
  if (duration === 10_080) return 'Semanal';
  if (duration % 1440 === 0) return `${duration / 1440} dias`;
  if (duration % 60 === 0) return `${duration / 60} horas`;
  return `${duration} min`;
}

function countdown(resetsAt) {
  if (!resetsAt) return 'Renovação indisponível';
  const minutes = Math.ceil((resetsAt * 1000 - Date.now()) / minute);
  if (minutes <= 0) return 'Renovando…';
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  if (days) return `Renova em ${days}d${hours ? ' ' + hours + 'h' : ''}`;
  if (hours) return `Renova em ${hours}h${rest ? ' ' + rest + 'min' : ''}`;
  return `Renova em ${rest} min`;
}

export function mountCodexLimits(card, preview) {
  card.innerHTML = `
    <h2>Limite do Codex</h2>
    <div class="codex-windows">
      ${windows.map(([, label]) => `
        <div class="codex-window">
          <div class="codex-ring"><strong>—</strong></div>
          <div class="codex-window-label">${label}</div>
          <p class="codex-renewal" hidden></p>
          <p class="codex-low" hidden>Limite baixo</p>
        </div>`).join('')}
    </div>
    <p class="small codex-status" role="status">Consultando…</p>`;
  const sections = card.querySelectorAll('.codex-window');
  const status = card.querySelector('.codex-status');

  function draw(limits) {
    status.hidden = Boolean(limits?.primary || limits?.secondary);
    if (!status.hidden) status.textContent = unavailableMessages[limits?.status] ?? 'Dados indisponíveis';
    windows.forEach(([key, fallback], index) => {
      const window = limits?.[key];
      const section = sections[index];
      const ring = section.querySelector('.codex-ring');
      const label = section.querySelector('.codex-window-label');
      const renewal = section.querySelector('.codex-renewal');
      const remaining = window?.remaining;
      ring.style.setProperty('--remaining', `${remaining ?? 0}%`);
      ring.querySelector('strong').textContent = remaining == null ? '—' : `${remaining}%`;
      label.textContent = windowLabel(window?.durationMins, fallback);
      ring.setAttribute('role', 'img');
      ring.setAttribute('aria-label', remaining == null
        ? `${label.textContent}: dados indisponíveis` : `${label.textContent}: ${remaining}% restantes`);
      renewal.hidden = !window;
      renewal.textContent = countdown(window?.resetsAt);
      renewal.title = window?.resetsAt ? timeFormat.format(window.resetsAt * 1000) : '';
      section.querySelector('.codex-low').hidden = remaining == null || remaining > 20;
    });
  }

  if (preview) {
    const now = Math.floor(Date.now() / 1000);
    draw({
      primary: { remaining: 55, durationMins: 300, resetsAt: now + 7_800 },
      secondary: { remaining: 77, durationMins: 10_080, resetsAt: now + 187_200 },
    });
    return;
  }

  let timer;
  let visible = false;
  let updating = false;
  async function refresh() {
    if (!visible || document.hidden || updating) return;
    updating = true;
    try {
      const result = await fetch('/api/codex/limits', { signal: AbortSignal.timeout(20_000) });
      if (!result.ok) throw new Error();
      draw(await result.json());
    } catch {
      draw(null);
    } finally {
      updating = false;
    }
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    clearInterval(timer);
    if (visible) {
      refresh();
      timer = setInterval(refresh, minute);
    }
  }).observe(card);
  document.addEventListener('visibilitychange', refresh);
}
