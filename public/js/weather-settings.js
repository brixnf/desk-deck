const search = document.querySelector('#weather-search');
const save = document.querySelector('#weather-save');
const results = document.querySelector('#weather-results');
const status = document.querySelector('#weather-status');
const current = document.querySelector('#weather-current');
const query = document.querySelector('#weather-city');
const locationEndpoint = '/api/weather-location';
let cities = [];
let savedCity;
let pendingCity;

function renderCurrentCity() {
  current.textContent = savedCity?.name ?? '';
  current.hidden = !current.textContent;
}

function showStatus(text, error = false) {
  status.textContent = text;
  status.toggleAttribute('data-error', error);
}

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
  const name = query.value.trim();
  save.hidden = true;
  selectCity(undefined);
  if (name.length < 3) {
    showStatus('Digite pelo menos três caracteres para buscar uma cidade.', true);
    query.focus();
    return;
  }
  const button = event.submitter;
  button.disabled = true;
  button.textContent = 'Buscando…';
  try {
    showStatus('Buscando cidades…');
    const params = new URLSearchParams({ name, language: 'pt', count: '10' });
    const data = await request('https://geocoding-api.open-meteo.com/v1/search?' + params);
    cities = (data.results ?? []).map(({ name, admin1, country, latitude, longitude }) => ({
      name: [...new Set([name, admin1, country].filter(Boolean))].join(', '), latitude, longitude,
    }));
    results.replaceChildren(...cities.map((city, index) => {
      const label = document.createElement('label');
      label.className = 'weather-result';
      const choice = document.createElement('input');
      choice.type = 'radio';
      choice.name = 'weather-result';
      choice.value = index;
      const name = document.createElement('span');
      name.textContent = city.name;
      label.append(choice, name);
      return label;
    }));
    save.hidden = cities.length === 0;
    showStatus(cities.length ? 'Selecione uma cidade para salvar.' : 'Nenhuma cidade encontrada.');
  } catch {
    showStatus('Não foi possível buscar a cidade. Verifique a conexão e tente novamente.', true);
  } finally {
    button.disabled = false;
    button.textContent = 'Buscar';
  }
});

results.addEventListener('change', ({ target }) => {
  if (target.name !== 'weather-result') return;
  const city = cities[Number(target.value)];
  selectCity(city);
  showStatus(weatherLocationDirty() ? `Selecionada: ${city.name}.` : 'Esta cidade já está configurada.');
});

export async function saveWeatherLocation() {
  const selected = pendingCity;
  const city = await request(locationEndpoint, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(selected),
  });
  savedCity = city;
  renderCurrentCity();
  if (pendingCity === selected) {
    selectCity(undefined);
    showStatus(`Cidade salva: ${city.name}.`);
    save.hidden = true;
  }
  return city;
}

export async function loadWeatherLocation() {
  try {
    const city = await request(locationEndpoint);
    savedCity = city;
    renderCurrentCity();
    document.dispatchEvent(new Event('weather-location-draft'));
    if (status.textContent === 'Carregando cidade…') showStatus(city ? '' : 'Busque uma cidade para ativar o widget de clima.');
  } catch {
    if (status.textContent === 'Carregando cidade…') showStatus('Não foi possível carregar a cidade.', true);
  }
}
