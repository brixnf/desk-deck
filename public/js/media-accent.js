export function coverAccent(image) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;

  let pixels;
  try {
    context.drawImage(image, 0, 0, 24, 24);
    pixels = context.getImageData(0, 0, 24, 24).data;
  } catch {
    return null;
  }

  const bins = Array.from({ length: 24 }, () => ({ x: 0, y: 0, weight: 0 }));
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    if (alpha < 200 || max < 54 || chroma < 23) continue;
    let sector = max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
    sector = (sector + 6) % 6;
    const angle = sector * Math.PI / 3;
    const bin = bins[Math.floor(sector * 4)];
    const weight = chroma * Math.min(1, max / 150);
    bin.weight += weight;
    bin.x += Math.cos(angle) * weight;
    bin.y += Math.sin(angle) * weight;
  }
  const strongest = bins.reduce((best, bin) => bin.weight > best.weight ? bin : best);
  if (!strongest.weight) return null;
  const hue = Math.round((Math.atan2(strongest.y, strongest.x) * 180 / Math.PI + 360) % 360);
  return `hsl(${hue} 72% 76%)`;
}
