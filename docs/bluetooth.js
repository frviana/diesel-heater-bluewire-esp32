const id = suffix => `52bd7e50-b695-4f67-b7a5-88fb0000000${suffix}`;
const service = id(1);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const pagePaths = new Set(['/', '/burner', '/lcd', '/dash', '/history', '/diag']);
const apiPaths = new Set(['/api/status', '/api/history', '/api/hist', '/api/cmd', '/api/unit',
  '/api/theme', '/api/auto', '/api/keep', '/logs.txt']);
const settingsPaths = new Set(['/api/network', '/api/network/scan', '/api/time', '/api/controller', '/api/room-sensor', '/api/heater-log/settings', '/api/weather']);
// Outside calls the sandboxed dashboard can't make itself: Open-Meteo and this page's geolocation.
const outsideGet = /^https:\/\/(api|geocoding-api)\.open-meteo\.com\/v1\/(forecast|search)\?/;
async function outside(path) {
  if (path !== 'geolocation') {
    const response = await fetch(path, {cache: 'no-store', referrerPolicy: 'no-referrer'});
    return {status: response.status, body: await response.arrayBuffer()};
  }
  const p = await new Promise((resolve, reject) => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(resolve, error => reject(new Error(error.message || 'Location unavailable')),
      {timeout: 15000, maximumAge: 3600000})
    : reject(new Error('This browser has no geolocation')));
  return {status: 200, body: new TextEncoder().encode(JSON.stringify({lat: p.coords.latitude, lon: p.coords.longitude})).buffer};
}

export class BluetoothTransport {
  constructor(rx, status, data) {
    this.rx = rx;
    this.status = status;
    this.data = data;
    this.queue = Promise.resolve();
  }

  request(target, {method = 'GET', body, signal} = {}) {
    const task = this.queue.then(() => this.transfer(target, method, body, signal));
    this.queue = task.catch(() => {});
    return task;
  }

  async transfer(target, method, body, signal) {
    if (!target.startsWith('/') || target.startsWith('//') || !['GET', 'POST'].includes(method)) {
      throw new Error('Invalid Bluetooth request.');
    }
    const separator = target.includes('?') ? '&' : '?';
    const message = textEncoder.encode((method === 'POST' ? 'P' : 'G') + target + (body ? separator + body : ''));
    if (message.length >= 896) throw new Error('The request is too long.');

    const check = () => signal?.throwIfAborted();
    const write = async bytes => {
      check();
      await this.rx.writeValueWithResponse(bytes);
    };
    check();
    try {
      for (let offset = 0; offset < message.length; offset += 19) {
        const part = message.subarray(offset, offset + 19);
        const packet = new Uint8Array(part.length + 1);
        packet[0] = offset === 0 ? 1 : 2;
        packet.set(part, 1);
        await write(packet);
      }
      await write(Uint8Array.of(3));

      let meta;
      const deadline = Date.now() + 8000;
      for (;;) {
        check();
        meta = await this.status.readValue();
        if (meta.byteLength !== 8 || meta.getUint8(0) === 5) throw new Error('The ESP32 rejected the Bluetooth request.');
        if (meta.getUint8(0) === 4) break;
        if (Date.now() >= deadline) throw new Error('The ESP32 did not respond.');
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      const size = meta.getUint32(4, true);
      const status = meta.getUint16(2, true);
      if (size > 48 * 1024 || status < 200 || status > 599) throw new Error('Invalid Bluetooth response.');

      const content = new Uint8Array(size);
      const select = new Uint8Array(5);
      select[0] = 4;
      const offsetBytes = new DataView(select.buffer);
      for (let offset = 0; offset < size; ) {
        offsetBytes.setUint32(1, offset, true);
        await write(select);
        const part = await this.data.readValue();
        if (!part.byteLength || part.byteLength > Math.min(480, size - offset)) throw new Error('Incomplete Bluetooth response.');
        content.set(new Uint8Array(part.buffer, part.byteOffset, part.byteLength), offset);
        offset += part.byteLength;
      }
      return {status, bytes: meta.getUint8(1) ? await gunzip(content) : content};
    } finally {
      try { await this.rx.writeValueWithResponse(Uint8Array.of(5)); } catch {}
    }
  }
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// This bridge runs inside the dashboard sandbox. The parent owns the BLE device.
function bridge(token) {
  const pending = new Map();
  let nextId = 0;
  const send = message => window.parent.postMessage({...message, token}, '*');
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.data?.token !== token) return;
    const {id, status, body, error} = event.data;
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    if (error) request.reject(new Error(error));
    else request.resolve(new Response(body, {status}));
  });
  window.heaterNavigate = path => send({type: 'navigate', path});
  window.fetch = (path, options = {}) => new Promise((resolve, reject) => {
    const signal = options.signal;
    signal?.throwIfAborted();
    const id = ++nextId;
    const abort = () => {
      pending.delete(id);
      send({type: 'cancel', id});
      reject(signal.reason);
    };
    signal?.addEventListener('abort', abort, {once: true});
    const finish = callback => value => {
      signal?.removeEventListener('abort', abort);
      callback(value);
    };
    pending.set(id, {resolve: finish(resolve), reject: finish(reject)});
    send({type: 'fetch', id, path: String(path), method: options.method || 'GET', body: options.body});
  });
  document.addEventListener('click', async event => {
    const anchor = event.target.closest('a[href]');
    const path = anchor?.getAttribute('href');
    if (!path?.startsWith('/') || path.startsWith('//')) return;
    event.preventDefault();
    if (path === '/logs.txt') {
      try {
        const response = await fetch(path);
        if (!response.ok) throw new Error(await response.text());
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = 'heater-logs.txt';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (error) {
        window.alert(error.message);
      }
    } else window.heaterNavigate(path);
  });
}

function initialize() {
  const $ = name => document.getElementById(name);
  const connect = $('connect'), disconnect = $('disconnect'), status = $('status');
  const dashboard = $('dashboard'), network = $('network'), form = $('network-form');
  const result = $('network-result'), save = $('save');
  const navRequests = new Map();
  let device, transport, token, core, navigation = 0, loadedSettings = false;

  function invalidatePage() {
    token = undefined;
    for (const request of navRequests.values()) request.abort();
    navRequests.clear();
  }

  function disconnected() {
    ++navigation;
    invalidatePage();
    device = undefined;
    transport = undefined;
    core = undefined;
    loadedSettings = false;
    dashboard.hidden = true;
    dashboard.removeAttribute('srcdoc');
    network.open = false;
    network.hidden = true;
    form.reset();
    for (const fields of form.querySelectorAll('fieldset')) fields.disabled = true;
    save.disabled = true;
    result.textContent = '';
    connect.hidden = false;
    connect.disabled = false;
    disconnect.hidden = true;
    status.textContent = 'Bluetooth disconnected.';
  }

  async function requestText(path, options) {
    const response = await transport.request(path, options);
    const text = textDecoder.decode(response.bytes);
    if (response.status >= 400) throw new Error(text || `ESP32 returned ${response.status}.`);
    return text;
  }

  async function show(path) {
    if (!pagePaths.has(path)) return;
    const current = ++navigation;
    invalidatePage();
    dashboard.hidden = true;
    status.textContent = 'Loading dashboard over Bluetooth…';
    try {
      let html = await requestText(path);
      if (path === '/diag') {
        const escaped = html.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'
          + '<style>body{background:#0d1117;color:#e8edf2;font:15px system-ui;margin:16px}a{color:#ff9853}pre{white-space:pre-wrap}</style>'
          + '</head><body><a href="/history">Back to history</a> · <a href="/logs.txt" download>Download logs</a><pre>'
          + escaped + '</pre></body></html>';
      }
      if (current !== navigation || !transport) return;
      if (html.includes('src="/core.js')) {
        if (core === undefined) core = await requestText('/core.js');
        const script = core.replace(/<\/script/gi, '<\\/script');
        html = html.replace(/<script src="\/core\.js[^"]*"><\/script>/, () => '<script>' + script + '</script>');
      }
      if (current !== navigation || !transport) return;
      token = crypto.randomUUID();
      const sandbox = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">'
        + '<script>(' + bridge.toString() + ')(' + JSON.stringify(token) + ')</script>';
      dashboard.srcdoc = html.replace('<head>', '<head>' + sandbox)
        .replace(/<link[^>]+href="\/(?:manifest\.json|icon-192\.png)"[^>]*>/g, '');
      dashboard.hidden = false;
      status.textContent = 'Connected over Bluetooth.';
    } catch (error) {
      if (current === navigation) status.textContent = error.message;
    }
  }

  window.addEventListener('message', async event => {
    const message = event.data;
    if (!transport || !token || event.source !== dashboard.contentWindow || message?.token !== token) return;
    if (message.type === 'navigate') { await show(message.path); return; }
    if (message.type === 'cancel') { navRequests.get(message.id)?.abort(); return; }
    if (message.type !== 'fetch' || typeof message.path !== 'string') return;
    if (message.method === 'GET' && (message.path === 'geolocation' || outsideGet.test(message.path))) {
      try {
        const {status, body} = await outside(message.path);
        if (message.token === token) event.source.postMessage({token, id: message.id, status, body}, '*', [body]);
      } catch (error) {
        if (message.token === token) event.source.postMessage({token, id: message.id, error: error.message}, '*');
      }
      return;
    }
    const path = message.path.split('?')[0];
    const canRead = message.method === 'GET' && (apiPaths.has(path) || settingsPaths.has(path));
    const canWrite = message.method === 'POST' && settingsPaths.has(path) && message.path === path
      && typeof message.body === 'string' && message.body.length < 768;
    if (!canRead && !canWrite) {
      event.source.postMessage({token, id: message.id, error: 'This request is unavailable over Bluetooth.'}, '*');
      return;
    }
    const request = new AbortController();
    navRequests.set(message.id, request);
    try {
      const {bytes, status} = await transport.request(message.path, {
        signal: request.signal,
        method: message.method,
        body: canWrite ? message.body : undefined
      });
      if (message.token === token) event.source.postMessage({token, id: message.id, status, body: bytes.buffer}, '*', [bytes.buffer]);
    } catch (error) {
      if (message.token === token) event.source.postMessage({token, id: message.id, error: error.message}, '*');
    } finally {
      if (navRequests.get(message.id) === request) navRequests.delete(message.id);
    }
  });

  async function refreshNetwork() {
    if (!transport || !network.open) return;
    try {
      const settings = JSON.parse(await requestText('/api/network'));
      if (!loadedSettings) {
        form.elements.homeSsid.value = settings.homeSsid;
        form.elements.hotspotSsid.value = settings.hotspotSsid;
        form.elements.homeOpen.checked = Boolean(settings.homeSsid && settings.homeOpen);
        loadedSettings = true;
        for (const fields of form.querySelectorAll('fieldset')) fields.disabled = false;
        save.disabled = false;
      }
      if (settings.homeIp) result.textContent = `Home Wi‑Fi IP ${settings.homeIp}`;
      else if (settings.hotspotIp) result.textContent = `Hotspot IP ${settings.hotspotIp}`;
      else result.textContent = 'Connecting to home Wi‑Fi…';
    } catch (error) {
      if (transport) result.textContent = error.message;
    }
  }

  connect.addEventListener('click', async () => {
    connect.disabled = true;
    let stage = 'discovery';
    try {
      if (!navigator.bluetooth) {
        throw new Error('This browser has no Web Bluetooth support. Try Chrome on Android or use the heater’s Wi-Fi dashboard.');
      }
      status.textContent = 'Look for HeaterCtl BLE in the browser picker.';
      const selected = await navigator.bluetooth.requestDevice({
        filters: [{services: [service]}, {name: 'HeaterCtl BLE'}],
        optionalServices: [service]
      });
      stage = 'pairing';
      device = selected;
      selected.addEventListener('gattserverdisconnected', () => {
        if (device === selected) disconnected();
      }, {once: true});
      const gatt = await selected.gatt.connect();
      const web = await gatt.getPrimaryService(service);
      const rx = await web.getCharacteristic(id(2));
      const meta = await web.getCharacteristic(id(3));
      const data = await web.getCharacteristic(id(4));
      transport = new BluetoothTransport(rx, meta, data);
      // Reading the authenticated characteristic triggers the OS pairing prompt.
      await meta.readValue();
      connect.hidden = true;
      disconnect.hidden = false;
      network.hidden = false;
      await show('/');
    } catch (error) {
      device?.gatt?.disconnect();
      disconnected();
      status.textContent = stage === 'discovery' && error.name === 'NotFoundError'
        ? 'No device was selected. Keep the heater powered nearby and choose HeaterCtl BLE in the browser picker. Wi-Fi is also available.'
        : stage === 'pairing'
          ? 'Could not open the Bluetooth dashboard. Retry pairing with the code from the USB serial monitor. ' + error.message
          : error.message;
    }
  });
  disconnect.addEventListener('click', () => device?.gatt?.disconnect());
  network.addEventListener('toggle', refreshNetwork);
  form.elements.homePass.addEventListener('input', () => {
    if (form.elements.homePass.value) form.elements.homeOpen.checked = false;
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    save.disabled = true;
    result.textContent = 'Saving…';
    const body = new URLSearchParams(new FormData(form)).toString();
    try {
      result.textContent = await requestText('/api/network', {method: 'POST', body});
      form.elements.homePass.value = '';
      form.elements.hotspotPass.value = '';
      setTimeout(refreshNetwork, 1500);
    } catch (error) {
      result.textContent = error.message;
    } finally {
      save.disabled = !transport;
    }
  });
  setInterval(refreshNetwork, 5000);
}

if (typeof document !== 'undefined') initialize();
