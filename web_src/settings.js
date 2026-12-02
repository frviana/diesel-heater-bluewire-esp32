// Shared dashboard settings for HTTP and the paired Bluetooth bridge.
(function () {
  const byId = id => document.getElementById(id);
  const post = (path, fields) => fetch(path, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded', 'X-Heater-Settings': '1'},
    body: new URLSearchParams(fields).toString()
  });
  async function read(response, json = true) {
    if (!response.ok) throw new Error(await response.text() || 'Could not reach the controller.');
    return json ? response.json() : response.text();
  }
  const get = path => fetch(path, {cache: 'no-store'}).then(response => read(response));
  const phoneZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC';
  let lastAutoSync = 0;
  async function syncClock(zone, automatic) {
    const fields = {epoch: Math.floor(Date.now() / 1000), auto: automatic ? '1' : '0'};
    if (zone) fields.zone = zone;
    return read(await post('/api/time', fields));
  }
  function showClock(clock) {
    byId('clockResult').textContent = clock.local
      ? clock.local.replace('T', ' ') + ' · ' + clock.source
      : 'Clock unsynced.';
  }
  function showNetwork(data) {
    const offline = {failed: 'Could not join ' + data.homeSsid, connecting: 'Connecting to ' + data.homeSsid,
      unconfigured: 'Home Wi-Fi unconfigured'}[data.homeState] || 'Home Wi-Fi disconnected';
    byId('networkStatus').textContent = data.connectedSsid
      ? data.connectedSsid + ' · ' + data.rssi + ' dBm' + (data.homeIp ? ' · ' + data.homeIp : '')
      : offline + (data.hotspotIp ? ' · Hotspot ' + data.hotspotIp : '');
  }
  function showRoomSensor(data) {
    const select = byId('roomSensor');
    select.value = data.sensor;
    const dht = select.querySelector('option[value="dht22"]');
    const ds = select.querySelector('option[value="ds18b20"]');
    if (dht && data.dhtPin != null) dht.textContent = 'DHT22 on GPIO ' + data.dhtPin;
    if (ds && data.dsPin != null) ds.textContent = 'DS18B20 on GPIO ' + data.dsPin;
    byId('roomSensorResult').textContent = data.sensor === 'ds18b20'
      ? 'Reading the DS18B20 on GPIO ' + data.pin + '.'
      : 'Reading the DHT22 on GPIO ' + data.pin + '.';
    const board = byId('boardLine');
    if (board) board.textContent = 'Board: ' + (data.board === 'esp32-c5' ? 'ESP32-C5' : 'ESP32') + '. The firmware build chooses these pins.';
  }
  function showController(data) {
    byId('controllerType').value = data.selected;
    byId('controllerResult').textContent = data.selected !== data.active
      ? 'Saved. Restart the ESP32 to apply this controller type.'
      : data.active === 'monitor' ? 'Listen-only is active.' : 'Standard BlueWire is active.';
  }
  async function action(button, status, process) {
    button.disabled = true;
    status.textContent = '';
    try { await process(); }
    catch (error) { status.textContent = error.message || 'Could not reach the controller.'; }
    finally { button.disabled = false; }
  }
  function setup() {
    const toggle = byId('openSettings'), panel = byId('dieselSettings');
    if (!toggle || !panel) return;
    const network = byId('networkSettings');
    const clock = byId('timeSettings');
    const controller = byId('controllerSettings');
    const roomSensor = byId('roomSensorSettings');
    const wifiResult = byId('networkResult');
    const clockResult = byId('clockResult');
    const controllerResult = byId('controllerResult');
    const roomSensorResult = byId('roomSensorResult');
    let loading = false;
    toggle.onclick = async () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (panel.hidden || loading) return;
      loading = true;
      for (const form of [network, clock, controller, roomSensor]) form.elements[0].disabled = true;
      await Promise.all([
        get('/api/network').then(data => {
          showNetwork(data);
          network.homeSsid.value = data.homeSsid;
          network.hotspotSsid.value = data.hotspotSsid;
          network.homeOpen.checked = Boolean(data.homeSsid && data.homeOpen);
          network.elements[0].disabled = false;
        }).catch(error => { wifiResult.textContent = error.message; }),
        get('/api/time').then(data => {
          showClock(data);
          clock.zone.value = data.zone;
          clock.elements[0].disabled = false;
        }).catch(error => { clockResult.textContent = error.message; }),
        get('/api/controller').then(data => {
          showController(data);
          controller.elements[0].disabled = false;
        }).catch(error => { controllerResult.textContent = error.message; }),
        get('/api/room-sensor').then(data => {
          showRoomSensor(data);
          roomSensor.elements[0].disabled = false;
        }).catch(error => { roomSensorResult.textContent = error.message; })
      ]);
      loading = false;
    };
    byId('scanWifi').onclick = () => action(byId('scanWifi'), wifiResult, async () => {
      wifiResult.textContent = 'Scanning nearby 2.4 GHz networks…';
      let scan = await read(await post('/api/network/scan', {}));
      for (let attempts = 0; scan.scanning && attempts < 20; ++attempts) {
        await new Promise(resolve => setTimeout(resolve, 800));
        scan = await get('/api/network/scan');
      }
      if (scan.scanning) throw new Error('Scan is still running. Try again in a moment.');
      const list = byId('wifiResults');
      list.replaceChildren(new Option('Choose a network', ''));
      for (const entry of scan.networks) {
        const option = new Option(entry.ssid + ' · ' + entry.rssi + ' dBm', entry.ssid);
        option.dataset.open = entry.open ? '1' : '0';
        list.add(option);
      }
      wifiResult.textContent = scan.networks.length ? '' : 'No networks found. Enter an SSID manually.';
    });
    byId('wifiResults').onchange = function () {
      if (!this.value) return;
      network.homeSsid.value = this.value;
      network.homeOpen.checked = this.selectedOptions[0].dataset.open === '1';
      network.homePass.value = '';
    };
    network.homePass.oninput = () => { if (network.homePass.value) network.homeOpen.checked = false; };
    network.homeOpen.onchange = () => { if (network.homeOpen.checked) network.homePass.value = ''; };
    network.onsubmit = event => {
      event.preventDefault();
      action(byId('saveNetwork'), wifiResult, async () => {
        const fields = Object.fromEntries(new FormData(network));
        const message = await read(await post('/api/network', fields), false);
        network.homePass.value = '';
        network.hotspotPass.value = '';
        wifiResult.textContent = message.startsWith('Saved.')
          ? message + ' If this page disconnects, reconnect on the new network or use the ESP32 hotspot or Bluetooth.'
          : message;
      });
    };
    byId('usePhoneZone').onclick = () => { clock.zone.value = phoneZone(); };
    clock.onsubmit = event => {
      event.preventDefault();
      action(byId('syncClock'), clockResult, async () => showClock(await syncClock(clock.zone.value.trim(), false)));
    };
    controller.onsubmit = event => {
      event.preventDefault();
      action(byId('saveController'), controllerResult, async () => {
        showController(await read(await post('/api/controller', {type: byId('controllerType').value})));
      });
    };
    roomSensor.onsubmit = event => {
      event.preventDefault();
      action(byId('saveRoomSensor'), roomSensorResult, async () => {
        showRoomSensor(await read(await post('/api/room-sensor', {sensor: byId('roomSensor').value})));
      });
    };
    setInterval(() => {
      if (panel.hidden || loading || byId('saveNetwork').disabled) return;
      get('/api/network').then(showNetwork).catch(() => {
        byId('networkStatus').textContent = 'Connection lost. Check the updated Wi-Fi or hotspot.';
      });
    }, 7000);
  }

  function observe(status) {
    if (status.clockReady !== false || Date.now() - lastAutoSync < 30000) return;
    lastAutoSync = Date.now();
    syncClock(phoneZone(), true).catch(() => {});
  }

  window.DieselSettings = {setup, observe};
})();
