const SWEEP = 270;
const STEP = 5;

function isLevel(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100;
}

function pointerAngle(event, dial) {
  const { left, top, width, height } = dial.getBoundingClientRect();
  const x = event.clientX - left - width / 2;
  const y = event.clientY - top - height / 2;
  return Math.hypot(x, y) < width * .14 ? null : Math.atan2(x, -y) * 180 / Math.PI;
}

export function mountVolumeControl(card, { bus, source, action, preview, requestVolume, rotary }) {
  const media = source === 'media';
  const title = media ? 'Volume da mídia' : 'Volume do Windows';
  const slider = `<input class="volume-range" type="range" min="0" max="100" value="0" aria-label="${title}" disabled>`;
  const controls = rotary
    ? `${slider}<div class="volume-dial" aria-hidden="true"><div class="volume-dial-face"></div></div>`
    : `<div class="volume-stepper">
        <button type="button" data-volume-step="-1" aria-label="Diminuir volume" disabled>−</button>
        ${slider}
        <button type="button" data-volume-step="1" aria-label="Aumentar volume" disabled>+</button>
      </div>`;
  card.innerHTML = `
    <div class="volume-heading">
      <h2 role="status">${title}</h2><strong aria-hidden="true">—</strong>
    </div>
    ${controls}`;
  const heading = card.querySelector('h2');
  const reading = card.querySelector('strong');
  const range = card.querySelector('input');
  const dial = card.querySelector('.volume-dial');
  const buttons = card.querySelectorAll('[data-volume-step]');
  let confirmed = null;
  let sessionId;
  let pending;
  let queued;
  let drag;

  function draw() {
    const level = Math.round(drag?.level ?? queued ?? pending?.level ?? confirmed ?? 0);
    const available = confirmed !== null;
    const label = `${level}%`;
    reading.textContent = available ? label : '—';
    range.value = String(level);
    range.disabled = preview || !available;
    range.setAttribute('aria-valuetext', available ? label : 'Indisponível');
    for (const button of buttons) {
      button.disabled = range.disabled || level === (button.dataset.volumeStep === '1' ? 100 : 0);
    }
    card.style.setProperty('--volume-level', label);
    if (dial) card.style.setProperty('--volume-angle', `${(level / 100 - .5) * SWEEP}deg`);
    card.toggleAttribute('data-volume-available', available);
  }

  bus.addEventListener('data', ({ detail }) => {
    if (detail.source !== source) return;
    const { payload } = detail;
    const wasAvailable = confirmed !== null;
    const level = media ? payload.volumeLevel : payload.level;
    if (media && sessionId !== payload.sessionId) {
      sessionId = payload.sessionId;
      pending = queued = drag = undefined;
    }
    confirmed = isLevel(level) ? level : null;
    if (confirmed === null) {
      drag = undefined;
      heading.textContent = media ? 'Volume da mídia indisponível' : 'Volume indisponível';
    } else if (!wasAvailable) {
      heading.textContent = title;
    }
    draw();
  });
  if (preview) return;

  function commit(level) {
    if (confirmed === null) { draw(); return; }
    if (pending) {
      queued = pending.level === level ? undefined : level;
    } else if (level !== confirmed) {
      const id = requestVolume(level, sessionId);
      if (id === undefined) heading.textContent = 'PC desconectado';
      else {
        pending = { id, level };
        heading.textContent = title;
      }
    }
    draw();
  }

  bus.addEventListener('action_result', ({ detail }) => {
    if (detail.id !== action || !pending || detail.requestId !== pending.id) return;
    pending = undefined;
    if (detail.ok && isLevel(detail.message)) {
      confirmed = detail.message;
      heading.textContent = title;
    } else {
      heading.textContent = 'Falha ao ajustar';
    }
    const next = queued;
    queued = undefined;
    if (next !== undefined) commit(next);
    else draw();
  });
  bus.addEventListener('status', ({ detail }) => {
    if (detail === 'online') heading.textContent = title;
    if (detail !== 'offline') return;
    const changing = Boolean(pending || drag);
    confirmed = null;
    sessionId = undefined;
    pending = queued = drag = undefined;
    heading.textContent = changing ? 'PC desconectado' : title;
    draw();
  });

  range.addEventListener('input', () => commit(range.valueAsNumber));
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const level = range.valueAsNumber + STEP * Number(button.dataset.volumeStep);
      commit(Math.max(0, Math.min(100, level)));
    });
  }
  if (!dial) return;
  dial.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || range.disabled || drag) return;
    const level = range.valueAsNumber;
    drag = { id: event.pointerId, angle: pointerAngle(event, dial), level, start: level };
    dial.setPointerCapture(event.pointerId);
  });
  dial.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const angle = pointerAngle(event, dial);
    if (angle !== null && drag.angle !== null) {
      const delta = (angle - drag.angle + 540) % 360 - 180;
      drag.level = Math.max(0, Math.min(100, drag.level + delta * 100 / SWEEP));
      draw();
    }
    drag.angle = angle;
  });
  function finish(event, apply) {
    if (drag?.id !== event.pointerId) return;
    const { level, start } = drag;
    drag = undefined;
    const rounded = Math.round(level);
    if (apply && rounded !== start) commit(rounded);
    else draw();
  }
  dial.addEventListener('pointerup', (event) => finish(event, true));
  dial.addEventListener('pointercancel', (event) => finish(event, false));
  dial.addEventListener('lostpointercapture', (event) => finish(event, false));
}
