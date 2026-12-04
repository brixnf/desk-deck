const pairingUsb = (action, proof) => fetch('/api/pairing/usb/' + action, {
  method: 'POST',
  headers: proof ? { 'X-DeskDeck-Invitation': proof } : {},
  cache: 'no-store',
  signal: AbortSignal.timeout(5000),
});

export async function ensurePaired({ offerUsb = false } = {}) {
  const address = new URL(location.href);
  const overLan = !['127.0.0.1', 'localhost'].includes(address.hostname);
  const openTicket = new URLSearchParams(address.hash.slice(1)).get('deskdeck-open');
  if (openTicket !== null) {
    address.hash = '';
    history.replaceState(history.state, '', address);
    try {
      const response = await fetch('/api/pairing/open', {
        method: 'POST', headers: { 'X-DeskDeck-Open': openTicket }, cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 204) return;
    } catch {}
  }
  let status;
  try { status = await fetch('/api/pairing', { cache: 'no-store' }); }
  catch { return; }
  if (status.status !== 401) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'deck-picker pairing-dialog';
  dialog.setAttribute('aria-labelledby', 'pairing-title');
  const logo = document.createElement('img');
  logo.src = '/brand/icon-192.png';
  logo.alt = '';
  logo.className = 'pairing-logo';
  const form = document.createElement('form');
  const label = document.createElement('label');
  label.textContent = 'Código completo do arquivo pareamento.txt no PC';
  const input = document.createElement('input');
  input.type = 'password';
  input.required = true;
  input.autocomplete = 'off';
  const submit = document.createElement('button');
  submit.textContent = 'Autorizar painel';
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  const heading = document.createElement('h2');
  heading.id = 'pairing-title';
  heading.textContent = offerUsb ? 'Vincular ao Desk Deck' : 'Autorizar este navegador';
  const instructions = document.createElement('p');
  instructions.textContent = overLan ? 'Abra o editor do Desk Deck no PC para autorizar este celular.' : offerUsb
    ? 'Conecte o celular ao PC por USB e abra o editor do DeskDeck.'
    : 'Digite o código de recuperação que está salvo no PC.';
  label.append(input);
  form.append(label, submit);
  dialog.append(logo, heading, instructions);
  const confirmationCode = document.createElement('output');
  confirmationCode.className = 'pairing-code';
  confirmationCode.hidden = true;
  const manual = document.createElement('details');
  const manualLabel = document.createElement('summary');
  manualLabel.textContent = 'Usar código manual';
  manual.append(manualLabel);
  if (offerUsb) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'pairing-primary';
    link.textContent = 'Vincular a este PC';
    dialog.append(link);
    if (!overLan) {
      manual.append(form);
      dialog.append(manual);
    }
  } else {
    submit.className = 'pairing-primary';
    dialog.append(form);
  }
  dialog.append(confirmationCode, feedback);
  document.body.append(dialog);
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  dialog.showModal();

  await new Promise((resolve) => {
    const finish = () => { dialog.remove(); resolve(); };
    const link = dialog.querySelector('button[type=button]');
    link?.addEventListener('click', async () => {
      const proof = Array.from(crypto.getRandomValues(new Uint8Array(24)),
        (value) => value.toString(16).padStart(2, '0')).join('');
      link.disabled = true;
      submit.disabled = true;
      feedback.textContent = 'Enviando pedido ao PC…';
      let completed = false;
      try {
        const response = await pairingUsb('request', proof);
        if (!response.ok) {
          feedback.textContent = response.status === 409
            ? 'Já existe um pedido no editor. Recuse-o ou espere expirar para tentar de novo.'
            : overLan ? 'Não foi possível iniciar o vínculo pela rede. Tente novamente.'
              : 'Não foi possível iniciar o vínculo pelo USB. Tente novamente ou use o código manual.';
          return;
        }
        const { confirmation } = await response.json();
        confirmationCode.textContent = confirmation;
        confirmationCode.hidden = false;
        heading.textContent = 'Aguardando autorização';
        instructions.hidden = link.hidden = manual.hidden = true;
        feedback.textContent = 'Confira este número no editor do PC.';
        for (let attempt = 0; attempt < 120; attempt++) {
          await new Promise((next) => setTimeout(next, 1000));
          const approval = await pairingUsb('redeem', proof).catch(() => null);
          if (!approval || approval.status === 202) continue;
          if (approval.status === 204) {
            completed = true;
            finish();
            return;
          }
          break;
        }
        feedback.textContent = 'O pedido foi recusado ou expirou. Tente novamente.';
      } catch {
        feedback.textContent = overLan ? 'Confira a conexão com o PC e tente novamente.'
          : 'Confira o cabo USB e se o Desk Deck está aberto no PC.';
      } finally {
        if (!completed) void pairingUsb('cancel', proof).catch(() => {});
        if (!completed) {
          confirmationCode.hidden = true;
          heading.textContent = 'Vincular ao Desk Deck';
          instructions.hidden = link.hidden = manual.hidden = false;
        }
        link.disabled = false;
        submit.disabled = false;
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = input.value.trim();
      if (!/^[\w-]{32}$/.test(code)) {
        feedback.textContent = 'Cole o código de 32 caracteres do arquivo pareamento.txt.';
        return;
      }
      submit.disabled = true;
      if (link) link.disabled = true;
      try {
        const result = await fetch('/api/pairing', {
          method: 'POST',
          headers: { 'X-DeskDeck-Pairing': code },
          cache: 'no-store',
        });
        if (result.status === 204) {
          finish();
          return;
        }
        feedback.textContent = 'Código recusado. Confira o arquivo no PC.';
      } catch {
        feedback.textContent = 'Confira a conexão com o Desk Deck e tente novamente.';
      } finally {
        submit.disabled = false;
        if (link) link.disabled = false;
      }
    });
  });
}

export function watchUsbPairing() {
  const section = document.getElementById('usb-pairing');
  const status = document.getElementById('usb-pairing-status');
  const code = document.getElementById('usb-pairing-code');
  const approve = document.getElementById('usb-pairing-approve');
  const deny = document.getElementById('usb-pairing-deny');
  let pending;
  let busy = false;
  let currentId;

  async function refresh() {
    if (!busy && !document.hidden) {
      try {
        const response = await pairingUsb('status');
        if (!response.ok) throw new Error();
        pending = await response.json();
        section.hidden = !pending.id;
        if (pending.id && currentId !== pending.id) section.open = true;
        currentId = pending.id;
        code.textContent = pending.id ? pending.confirmation ?? '' : '';
        code.hidden = !code.textContent;
        status.textContent = pending.approved
          ? 'Autorizado. Aguardando o celular abrir o painel.'
          : pending.id ? 'Autorize somente se o celular mostrar este número.' : '';
        approve.hidden = !pending.id || pending.approved;
        deny.hidden = !pending.id;
      } catch {
        section.hidden = true;
      }
    }
    setTimeout(refresh, 1500);
  }

  for (const [button, action] of [[approve, 'approve'], [deny, 'deny']]) {
    button.addEventListener('click', async () => {
      if (busy || !pending?.id) return;
      busy = approve.disabled = deny.disabled = true;
      try {
        const response = await pairingUsb(action, pending.id);
        if (!response.ok) throw new Error();
        if (action === 'approve') {
          status.textContent = 'Autorizado. Aguardando o celular abrir o painel.';
          approve.hidden = true;
        } else {
          section.hidden = true;
        }
      } catch {
        status.textContent = 'Não foi possível atualizar o pedido. Confira se ainda está ativo no celular.';
      } finally {
        busy = approve.disabled = deny.disabled = false;
      }
    });
  }
  void refresh();
}
