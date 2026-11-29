const search = document.querySelector('#weather-search');
const save = document.querySelector('#weather-save');
const results = document.querySelector('#weather-results');
const status = document.querySelector('#weather-status');
const query = document.querySelector('#weather-city');
const locationEndpoint = '/api/weather-location';
let cities = [];
let savedCity;
let pendingCity;

function selectCity(city) {
  pendingCity = city;
  document.dispatchEvent(new Event('weather-location-draft'));
}

export function weatherLocationDirty() {
  return Boolean(pendingCity) && JSON.stringify(pendingCity) !== JSON.stringify(savedCity);
}

async function request(url, options) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

search.addEventListener('submit', async (event) => {
  event.preventDefault();
  save.hidden = true;
  selectCity(undefined);
  const button = event.submitter;
  button.disabled = true;
  try {
    status.textContent = 'Buscando cidades…';
    const params = new URLSearchParams({ name: query.value.trim(), language: 'pt', count: '10' });
    const data = await request('https://geocoding-api.open-meteo.com/v1/search?' + params);
    cities = (data.results ?? []).map(({ name, admin1, country, latitude, longitude }) => ({
      name: [...new Set([name, admin1, country].filter(Boolean))].join(', '), latitude, longitude,
    }));
    results.replaceChildren(...cities.map((city, index) => new Option(city.name, index)));
    save.hidden = cities.length === 0;
    selectCity(cities[results.selectedIndex]);
    status.textContent = cities.length ? 'Escolha a cidade e salve as alterações.' : 'Nenhuma cidade encontrada.';
  } catch {
    status.textContent = 'Não foi possível buscar cidades. Verifique a conexão e tente novamente.';
  } finally { button.disabled = false; }
});

results.addEventListener('change', () => selectCity(cities[results.selectedIndex]));

export async function saveWeatherLocation() {
  const selected = pendingCity;
  const city = await request(locationEndpoint, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(selected),
  });
  savedCity = city;
  if (pendingCity === selected) {
    selectCity(undefined);
    status.textContent = `${city.name} salva.`;
    save.hidden = true;
  }
  return city;
}

export async function loadWeatherLocation() {
  try {
    const city = await request(locationEndpoint);
    savedCity = city;
    document.dispatchEvent(new Event('weather-location-draft'));
    if (status.textContent === 'Carregando cidade…') status.textContent = city?.name ?? 'Nenhuma cidade configurada.';
  } catch {
    if (status.textContent === 'Carregando cidade…') status.textContent = 'Não foi possível carregar a cidade.';
  }
}
