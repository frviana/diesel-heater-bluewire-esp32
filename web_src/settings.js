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
  let lastAutoSync = 0, lastWeatherPush = 0;
  // Open-Meteo: no key, CORS open. Over Bluetooth the parent page makes these calls.
  const METEO = 'https://api.open-meteo.com/v1/forecast?current=temperature_2m&timeformat=unixtime';
  async function findPlace(text) {
    const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) return {lat: m[1], lon: m[2], place: ''};
    const data = await get('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(text.trim()));
    const hit = data.results && data.results[0];
    if (!hit) throw new Error('No place found for "' + text.trim() + '". Try a nearby town or latitude,longitude.');
    return {lat: hit.latitude, lon: hit.longitude, place: [hit.name, hit.admin1, hit.country_code].filter(Boolean).join(', ')};
  }
  function locate() {
    if (window.heaterNavigate) return get('geolocation');              // Bluetooth page: the HTTPS parent asks
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation || !window.isSecureContext)
        return reject(new Error('The browser only shares location with HTTPS pages. Type a place instead.'));
      navigator.geolocation.getCurrentPosition(
        p => resolve({lat: p.coords.latitude, lon: p.coords.longitude}),
        e => reject(new Error((e.message || 'Location unavailable') + '. Type a place instead.')),
        {timeout: 15000, maximumAge: 3600000});
    });
  }
  async function pushWeather(wx) {                                       // the phone fetches when the ESP32 can't
    const data = await get(METEO + '&latitude=' + wx.lat + '&longitude=' + wx.lon);
    return read(await post('/api/weather', {t: data.current.temperature_2m, obs: data.current.time}));
  }
  function showWeather(data) {
    byId('weatherResult').textContent = data.lat == null ? 'No location saved.'
      : 'Location: ' + (data.place || data.lat + ', ' + data.lon)
        + (data.t == null ? ' · no current reading yet' : ' · ' + (window.H && H.unit === 'F' ? Math.round(data.t * 9 / 5 + 32) + ' °F, ' : data.t + ' °C, ') + Math.round(data.age / 60) + ' min old ('
          + (data.src === 'phone' ? 'via phone' : 'ESP32') + ')');
  }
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
    const weather = byId('weatherSettings');
    const weatherResult = byId('weatherResult');
    let loading = false;
    toggle.onclick = async () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (panel.hidden || loading) return;
      loading = true;
      for (const form of [network, clock, controller, roomSensor, weather]) form.elements[0].disabled = true;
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
        }).catch(error => { roomSensorResult.textContent = error.message; }),
        get('/api/weather').then(data => {
          showWeather(data);
          weather.place.value = data.place || (data.lat == null ? '' : data.lat + ',' + data.lon);
          weather.elements[0].disabled = false;
        }).catch(error => { weatherResult.textContent = error.message; })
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
    const saveWeather = async found => {
      const data = await read(await post('/api/weather', found));
      lastWeatherPush = Date.now();
      showWeather(await pushWeather(data).catch(() => data));
    };
    weather.onsubmit = event => {
      event.preventDefault();
      action(byId('saveWeather'), weatherResult, async () => saveWeather(await findPlace(weather.place.value)));
    };
    byId('locateMe').onclick = () => action(byId('locateMe'), weatherResult, async () => {
      weatherResult.textContent = 'Asking for this device\'s location…';
      const found = await locate();
      found.lat = (+found.lat).toFixed(3); found.lon = (+found.lon).toFixed(3); found.place = '';
      weather.place.value = found.lat + ',' + found.lon;
      await saveWeather(found);
    });
    byId('clearWeather').onclick = () => action(byId('clearWeather'), weatherResult, async () => {
      showWeather(await read(await post('/api/weather', {clear: '1'})));
      weather.place.value = '';
    });
    setInterval(() => {
      if (panel.hidden || loading || byId('saveNetwork').disabled) return;
      get('/api/network').then(showNetwork).catch(() => {
        byId('networkStatus').textContent = 'Connection lost. Check the updated Wi-Fi or hotspot.';
      });
    }, 7000);
  }

  function observe(status) {
    const wx = status.wx;
    if (wx && wx.lat != null && !(wx.age < 1800) && Date.now() - lastWeatherPush > 900000) {
      lastWeatherPush = Date.now();
      pushWeather(wx).catch(() => {});
    }
    if (status.clockReady !== false || Date.now() - lastAutoSync < 30000) return;
    lastAutoSync = Date.now();
    syncClock(phoneZone(), true).catch(() => {});
  }

  window.DieselSettings = {setup, observe};
})();
