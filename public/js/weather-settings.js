const search = document.querySelector('#weather-search');
const save = document.querySelector('#weather-save');
const results = document.querySelector('#weather-results');
const status = document.querySelector('#weather-status');
const query = document.querySelector('#weather-city');
const locationEndpoint = '/api/weather-location';
let cities = [];

async function request(url, options) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

search.addEventListener('submit', async (event) => {
  event.preventDefault();
  save.hidden = true;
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
    status.textContent = cities.length ? 'Escolha a cidade para o relógio.' : 'Nenhuma cidade encontrada.';
  } catch {
    status.textContent = 'Não foi possível buscar cidades. Verifique a conexão e tente novamente.';
  } finally { button.disabled = false; }
});

save.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  search.querySelector('button').disabled = true;
  try {
    const city = await request(locationEndpoint, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cities[results.selectedIndex]),
    });
    status.textContent = `${city.name} salva. Reabra o painel para atualizar o clima agora.`;
    save.hidden = true;
  } catch {
    status.textContent = 'Não foi possível salvar a cidade. Abra o editor no PC e tente novamente.';
  } finally {
    button.disabled = false;
    search.querySelector('button').disabled = false;
  }
});

export async function loadWeatherLocation() {
  try {
    const city = await request(locationEndpoint);
    if (status.textContent === 'Carregando cidade…') status.textContent = city?.name ?? 'Nenhuma cidade configurada.';
  } catch {
    if (status.textContent === 'Carregando cidade…') status.textContent = 'Não foi possível carregar a cidade.';
  }
}
