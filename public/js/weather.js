const TEST_CITY = { name: 'São Paulo', latitude: -23.55, longitude: -46.63 };

const cloud = '<path d="M6.5 18a4 4 0 1 1 .4-8 5.5 5.5 0 0 1 10.4 1.4 3.3 3.3 0 1 1 .7 6.6Z"/>';
const smallCloud = '<path d="M7 14a3 3 0 1 1 .7-5.9 4.5 4.5 0 0 1 8.7.9 2.5 2.5 0 1 1 .6 5Z"/>';
const icons = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19m0-14-1.4 1.4M6.4 17.6 5 19"/>',
  partial: '<path d="M7 11a4 4 0 1 1 7-3M10 2v1M3 5l1 1m13-1-1 1M2 10h1"/>' + cloud,
  cloud,
  fog: smallCloud + '<path d="M6 17h12m-9 3h10"/>',
  rain: smallCloud + '<path d="m8 17-1 3m5-3-1 3m5-3-1 3"/>',
  snow: smallCloud + '<path d="M8 18h.01m4 2h.01m4-2h.01" stroke-width="3"/>',
  storm: smallCloud + '<path d="m12 14-2 4h4l-2 3"/>',
};

function condition(code) {
  if (code === 0) return ['Céu limpo', 'sun'];
  if (code <= 2) return ['Parcialmente nublado', 'partial'];
  if (code === 3) return ['Nublado', 'cloud'];
  if (code <= 48) return ['Neblina', 'fog'];
  if (code <= 57) return ['Garoa', 'rain'];
  if (code <= 67) return ['Chuva', 'rain'];
  if (code <= 77) return ['Neve', 'snow'];
  if (code <= 82) return ['Pancadas de chuva', 'rain'];
  if (code <= 86) return ['Pancadas de neve', 'snow'];
  return ['Trovoadas', 'storm'];
}

export function weather(el, preview = false) {
  el.innerHTML = `
    <div class="weather-reading">
      <svg class="weather-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" hidden></svg>
      <strong class="weather-temperature">— °C</strong>
    </div><div><span class="weather-city"></span><p class="small weather-condition" role="status">Atualizando clima…</p></div>`;
  const temperature = el.querySelector('.weather-temperature');
  const description = el.querySelector('.weather-condition');
  const icon = el.querySelector('.weather-icon');
  const city = el.querySelector('.weather-city');

  function render(celsius, code) {
    const [label, type] = condition(code);
    temperature.textContent = `${Math.round(celsius)} °C`;
    description.textContent = label;
    icon.dataset.condition = type;
    icon.innerHTML = icons[type];
    icon.removeAttribute('hidden');
  }

  if (preview) {
    city.textContent = TEST_CITY.name;
    render(24, 2);
    return;
  }

  async function update() {
    try {
      const settings = await fetch('/api/weather-location', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!settings.ok) throw new Error('Localização indisponível');
      const location = await settings.json();
      if (!location) {
        city.textContent = '';
        description.textContent = 'Escolha a cidade no editor';
        return;
      }
      const { name, latitude, longitude } = location;
      city.textContent = name;
      const params = new URLSearchParams({ latitude, longitude, current: 'temperature_2m,weather_code' });
      const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Clima indisponível');
      const { current } = await response.json();
      if (!Number.isFinite(current?.temperature_2m) || !Number.isFinite(current?.weather_code)) {
        throw new Error('Clima indisponível');
      }
      render(current.temperature_2m, current.weather_code);
    } catch {
      temperature.textContent = '— °C';
      description.textContent = 'Clima indisponível';
      icon.setAttribute('hidden', '');
    }
  }

  update();
  setInterval(update, 15 * 60_000);
}
