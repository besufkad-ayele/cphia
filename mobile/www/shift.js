const el = (id) => document.getElementById(id);
const native = capacitorExports.registerPlugin('ShiftLocation');
let session;
function render(active, message) {
  el('pair').hidden = active || !!session;
  el('review').hidden = active || !session;
  el('stop').hidden = !active;
  el('state').textContent = message || (active ? 'Sharing enabled' : 'Sharing is off');
}
async function refresh() {
  if (!capacitorExports.Capacitor.isNativePlatform()) return;
  const status = await native.status();
  if (status.active) session = undefined;
  if (!session) render(status.active, status.message);
}
el('pair').onsubmit = async (event) => {
  event.preventDefault();
  const code = el('code').value.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[0-9A-F]{20}$/.test(code)) {
    el('error').textContent = 'Enter all 20 characters of your code.';
    return;
  }
  el('link').disabled = true;
  try {
    const response = await capacitorExports.CapacitorHttp.post({
      url: endpoint,
      headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' },
      data: { action: 'pair' },
      disableRedirects: true,
      readTimeout: 10000,
      connectTimeout: 10000,
    });
    if (response.status !== 200 || !response.data.token) throw Error();
    session = response.data;
    el('code').value = '';
    el('error').textContent = '';
    el('team').textContent = session.team + ' · Ends ' + new Date(session.end).toLocaleString();
    el('retention').textContent =
      (session.replay ? 'Route playback enabled for authorized managers for up to seven days. ' : 'Route playback off. ') +
      'Retention: ' + session.retention + ' days. Start within five minutes of generating the code.';
    render(false, 'Paired · GPS off');
  } catch {
    el('error').textContent = 'Could not pair. Check your connection and request a fresh code.';
  } finally {
    el('link').disabled = false;
  }
};
el('cancel').onclick = () => {
  session = undefined;
  el('error').textContent = '';
  render(false);
};
el('start').onclick = async () => {
  if (!session) return;
  el('start').disabled = el('cancel').disabled = true;
  el('error').textContent = '';
  try {
    await native.start({ url: endpoint, token: session.token, end: session.end });
    session = undefined;
    render(true, 'Waiting for GPS…');
  } catch {
    el('error').textContent =
      'Unable to start. Allow precise location and Android notifications, then check the shift time.';
  } finally {
    el('start').disabled = el('cancel').disabled = false;
  }
};
el('stop').onclick = async () => {
  await native.stop();
  session = undefined;
  render(false);
};
if (endpoint.includes('.invalid/') || !capacitorExports.Capacitor.isNativePlatform()) {
  el('link').disabled = true;
  el('error').textContent = 'Install a configured CPHIA Shift build to pair this device.';
} else {
  refresh();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 3000);
}
