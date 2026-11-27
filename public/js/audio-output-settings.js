const form = document.getElementById('audio-output-form');
const panel = form.closest('details');
const status = document.getElementById('audio-output-status');
const refresh = document.getElementById('refresh-audio-outputs');
const submit = form.querySelector('[type="submit"]');
const fields = [form.elements.first, form.elements.second];
let loaded = false;
let busy = false;
let outputCount = 0;

function render({ outputs, pair }) {
  loaded = true;
  outputCount = outputs.length;
  fields.forEach((field, index) => {
    field.replaceChildren(new Option('Escolher saída', ''), ...outputs.map(({ id, name, active }) =>
      new Option(active ? `${name} (atual)` : name, id)));
    if (pair[index] && !outputs.some(({ id }) => id === pair[index])) {
      field.add(new Option('Saída salva desconectada', pair[index]));
    }
    field.value = pair[index] ?? '';
  });
}

async function update(pair) {
  if (busy) return;
  busy = true;
  refresh.disabled = submit.disabled = true;
  for (const field of fields) field.disabled = true;
  status.textContent = pair ? 'Salvando…' : 'Buscando saídas…';
  try {
    const response = await fetch('/api/audio-output', pair ? {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pair }),
    } : undefined);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    render(data);
    status.textContent = pair ? 'Saídas salvas. Use o atalho no painel.' :
      outputCount < 2 ? 'Conecte duas saídas de áudio e atualize a lista.' : '';
  } catch (error) {
    status.textContent = error.message || 'Não foi possível consultar as saídas.';
  } finally {
    busy = false;
    refresh.disabled = false;
    for (const field of fields) field.disabled = !loaded;
    submit.disabled = outputCount < 2;
  }
}

export function showAudioOutputSettings(show) {
  if (panel.hidden === !show) return;
  panel.hidden = !show;
  panel.open = show;
}

panel.addEventListener('toggle', () => { if (!panel.hidden && panel.open && !loaded) update(); });
refresh.addEventListener('click', () => update());
form.addEventListener('submit', (event) => {
  event.preventDefault();
  update(fields.map((field) => field.value));
});
