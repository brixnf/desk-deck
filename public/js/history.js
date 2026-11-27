const WINDOW_MS = 60_000;
const FRAME_MS = 1000 / 24;

export function historyChart(canvas, { dynamicScale = false, signal } = {}) {
  const samples = [];
  const ctx = canvas.getContext('2d');
  let width = 0, height = 0;
  let color = '#82d7f7';
  let visible = false;
  let frame = 0;
  let lastFrame = 0;
  const animate = !signal && !matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw(recent = Date.now()) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const bottom = height - 1;
    while (samples.length > 1 && samples[1].time < recent - WINDOW_MS) samples.shift();
    const max = dynamicScale ? Math.max(1, ...samples.flatMap(({ values }) => values.filter(Number.isFinite))) : 100;
    for (const [index, stroke] of (dynamicScale ? [color, '#67aaff'] : [color]).entries()) {
      let segment = [];
      function plot() {
        if (!segment.length) return;
        const [[firstX, firstY]] = segment;
        ctx.beginPath();
        ctx.moveTo(firstX, firstY);
        for (const [x, y] of segment) ctx.lineTo(x, y);
        if (segment.length === 1) ctx.lineTo(firstX - 1, firstY);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.8;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(index === 1 ? [5, 4] : []);
        ctx.stroke();
        ctx.lineTo(segment.at(-1)[0], bottom);
        ctx.lineTo(firstX, bottom);
        ctx.closePath();
        const area = ctx.createLinearGradient(0, 0, 0, height);
        area.addColorStop(0, stroke + '58');
        area.addColorStop(1, stroke + '10');
        ctx.fillStyle = area;
        ctx.fill();
        segment = [];
      }
      for (const { time, values } of samples) {
        if (segment.length && time - segment.at(-1)[2] > 2500) plot();
        const value = values[index];
        if (!Number.isFinite(value)) { plot(); continue; }
        const x = (width - 1) * (1 - (recent - time) / WINDOW_MS);
        const y = bottom - (bottom - 1) * Math.max(0, Math.min(1, value / max));
        segment.push([x, y, time]);
      }
      plot();
    }
  }

  function tick(time) {
    frame = 0;
    if (!visible || document.hidden || !samples.length) return;
    if (time - lastFrame >= FRAME_MS - 1) {
      draw();
      lastFrame = time;
    }
    frame = requestAnimationFrame(tick);
  }

  function refresh() {
    if (!visible || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    draw();
    if (animate && samples.length && !frame) frame = requestAnimationFrame(tick);
  }

  const observer = new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    if (!width || !height) return;
    color = getComputedStyle(canvas).getPropertyValue('--metric').trim() || '#82d7f7';
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    refresh();
  });
  observer.observe(canvas);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  intersection.observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  signal?.addEventListener('abort', () => {
    observer.disconnect();
    intersection.disconnect();
    document.removeEventListener('visibilitychange', refresh);
    cancelAnimationFrame(frame);
  }, { once: true });
  return (...values) => {
    const time = Date.now();
    samples.push({ time, values });
    while (samples.length > 1 && samples[1].time < time - WINDOW_MS) samples.shift();
    refresh();
  };
}
