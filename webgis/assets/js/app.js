/* CafeYuk! — halaman Cari Cafe */
(function () {
  'use strict';
  var C = window.CafeCore;
  var esc = C.escapeHtml;

  var KALSEL_CENTER = [-3.32, 114.59]; // Banjarmasin, dipakai bila lokasi tidak diizinkan
  var NEAR_KM = 5;

  var map = L.map('map', { zoomControl: true, preferCanvas: false, minZoom: 7, maxZoom: 19 }).setView([-2.9, 115.4], 8);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  map.createPane('base');   map.getPane('base').style.zIndex = 300;
  map.createPane('cafes');  map.getPane('cafes').style.zIndex = 450;
  var baseRenderer = L.canvas({ pane: 'base', padding: 0.3 });
  var cafeRenderer = L.svg({ pane: 'cafes', padding: 0.3 });

  var cafes = [];
  var cafeLayer = L.layerGroup().addTo(map);
  var userLoc = null, userMarker = null, userCircle = null;
  var selected = null;
  var chips = {};
  var els = {
    kota: document.getElementById('f-kota'), q: document.getElementById('f-q'),
    cat: document.getElementById('f-cat'), rating: document.getElementById('f-rating'),
    price: document.getElementById('f-price'), wifi: document.getElementById('f-wifi'),
    count: document.getElementById('count'), head: document.getElementById('side-head'),
    body: document.getElementById('side-body'), loading: document.getElementById('loading'),
    loadingText: document.getElementById('loading-text')
  };

  // ---------- Muat 3 peta ----------
  var ids = ['peta1', 'peta2', 'peta3'];
  var done = 0;
  var loads = ids.map(function (id) {
    return C.loadRegion(id).then(function (data) {
      var region = C.REGIONS[id];
      C.addBaseLayers(map, region, data, { renderer: baseRenderer });
      addCafes(region, data.points);
      done++;
      els.loadingText.textContent = 'Menyeduh peta… (' + done + '/3)';
    });
  });
  Promise.all(loads).then(function () {
    els.loading.hidden = true;
    buildOptions();
    applyFilters(true);
    locateUser(false);
  }).catch(function (err) {
    els.loadingText.textContent = 'Maaf, peta gagal dimuat. ' + err.message;
  });

  function normCat(c) {
    if (!c) return 'Lainnya';
    if (/^coffee\s?shop$/i.test(c)) return 'Coffee shop';
    return c;
  }

  function radiusFor(z) { return z <= 11 ? 3.2 : Math.min(3.2 + (z - 11) * 1.3, 11); }

  function addCafes(region, geo) {
    (geo.features || []).forEach(function (f) {
      var p = f.properties || {};
      var c = f.geometry && f.geometry.coordinates;
      if (!c) return;
      var latlng = [c[1], c[0]];
      var cafe = {
        p: p, latlng: latlng, region: region,
        cat: normCat(p.category),
        rating: Number(p.review_rating) || 0,
        priceMin: C.parseRupiah(p.harga_min),
        priceMax: C.parseRupiah(p.harga_max),
        h24: C.is24h(p.open_hours),
        late: C.opensLate(p.open_hours),
        day: C.opensDaytime(p.open_hours),
        search: ((p.title || '') + ' ' + (p.address || '')).toLowerCase()
      };
      var base = {
        renderer: cafeRenderer, pane: 'cafes', radius: radiusFor(map.getZoom()),
        fill: true, fillColor: C.pointFill(p.review_count, region), fillOpacity: 1, opacity: 1
      };
      var st = region.pointStroke;
      base.stroke = st.stroke; if (st.stroke) { base.color = st.color; base.weight = st.weight; }
      cafe.baseStyle = base;
      cafe.marker = L.circleMarker(latlng, base);
      cafe.marker.bindTooltip(tooltipHtml(cafe), { className: 'cafe-tip', direction: 'top', offset: [0, -8], opacity: 1 });
      cafe.marker.on('click', function () { selectCafe(cafe, false); });
      cafe.marker.on('mouseover', function () { if (selected !== cafe) cafe.marker.setStyle({ stroke: true, color: '#000500', weight: 2.5 }); });
      cafe.marker.on('mouseout', function () { if (selected !== cafe) cafe.marker.setStyle(restStyle(cafe)); });
      cafes.push(cafe);
    });
  }

  function restStyle(cafe) {
    var b = cafe.baseStyle;
    return { stroke: b.stroke, color: b.color || '#000500', weight: b.weight || 0, radius: radiusFor(map.getZoom()) };
  }

  map.on('zoomend', function () {
    var r = radiusFor(map.getZoom());
    cafes.forEach(function (c) { c.marker.setRadius(c === selected ? r + 4 : r); });
  });

  // ---------- Pop-up hover ----------
  function tooltipHtml(cafe) {
    var p = cafe.p;
    var price = C.priceText(p);
    var wifi = C.wifiText(p.ketersediaan_wifi);
    return '<div class="tip-head">' + esc(p.title) + '</div>' +
      '<div class="tip-body">' +
      '<p>' + esc(p.address || 'Alamat belum tersedia') + '</p>' +
      '<div class="tip-row">' +
      '<span class="tag y">' + (price ? esc(price) : 'Harga: belum ada info') + '</span>' +
      '<span class="tag">WiFi: ' + (wifi ? esc(wifi) : 'belum ada info') + '</span>' +
      '</div>' +
      '<p class="tip-hint">Klik titik untuk detail →</p>' +
      '</div>';
  }

  // ---------- Opsi filter ----------
  function buildOptions() {
    var kotas = {}, cats = {};
    cafes.forEach(function (c) {
      if (c.p.kota_kabupaten) kotas[c.p.kota_kabupaten] = (kotas[c.p.kota_kabupaten] || 0) + 1;
      cats[c.cat] = (cats[c.cat] || 0) + 1;
    });
    Object.keys(kotas).sort(function (a, b) {
      return a.replace(/^(Kota|Kabupaten) /, '').localeCompare(b.replace(/^(Kota|Kabupaten) /, ''));
    }).forEach(function (k) {
      var o = document.createElement('option'); o.value = k; o.textContent = k + ' (' + kotas[k] + ')';
      els.kota.appendChild(o);
    });
    Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).forEach(function (k) {
      var o = document.createElement('option'); o.value = k; o.textContent = k + ' (' + cats[k] + ')';
      els.cat.appendChild(o);
    });
  }

  // ---------- Filter ----------
  // Kisaran harga: "dibawah X" memakai harga_max; "diatas 100 ribu" memakai
  // nilai tengah harga_min–harga_max. Cafe tanpa info harga tidak ikut tampil.
  function priceMatch(c, v) {
    if (!v) return true;
    var min = c.priceMin, max = c.priceMax;
    if (min === null && max === null) return false;
    var top = max !== null ? max : min;
    if (v === 'u25') return top < 25000;
    if (v === 'u50') return top < 50000;
    if (v === 'u100') return top < 100000;
    if (v === 'o100') {
      var mid = min !== null && max !== null ? (min + max) / 2 : top;
      return mid >= 100000;
    }
    return true;
  }
  function wifiMatch(c, v) {
    if (!v) return true;
    var w = c.p.ketersediaan_wifi;
    if (v === 'unknown') return !w || w === 'Tidak tahu';
    return w === v;
  }

  var visible = [];
  function applyFilters(fit) {
    var kota = els.kota.value, q = els.q.value.trim().toLowerCase(), cat = els.cat.value;
    var minR = Number(els.rating.value) || 0, price = els.price.value, wifi = els.wifi.value;
    if (window.CafeDropdown) window.CafeDropdown.refreshAll();
    visible = cafes.filter(function (c) {
      if (kota && c.p.kota_kabupaten !== kota) return false;
      if (q && c.search.indexOf(q) === -1) return false;
      if (cat && c.cat !== cat) return false;
      if (minR && c.rating < minR) return false;
      if (!priceMatch(c, price)) return false;
      if (!wifiMatch(c, wifi)) return false;
      if (chips.nongkrong && !(c.late && c.cat !== 'Restaurant')) return false;
      if (chips.wfc && !(c.p.ketersediaan_wifi === 'Ada' && c.day)) return false;
      if (chips.h24 && !c.h24) return false;
      if (chips.near) {
        if (!userLoc) return false;
        if (C.distanceKm(userLoc, c.latlng) > NEAR_KM) return false;
      }
      return true;
    });
    cafeLayer.clearLayers();
    visible.forEach(function (c) { cafeLayer.addLayer(c.marker); });
    if (selected && visible.indexOf(selected) === -1) cafeLayer.addLayer(selected.marker);
    els.count.textContent = visible.length + ' dari ' + cafes.length + ' cafe';
    if (fit) fitVisible();
    if (!selected) renderList();
  }

  function fitVisible() {
    var pts = visible.map(function (c) { return c.latlng; });
    if (chips.near && userLoc) pts.push(userLoc);
    if (!pts.length) return;
    if (pts.length === 1) { map.setView(pts[0], 15); return; }
    map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 });
  }

  // ---------- Panel kanan: daftar terdekat ----------
  function refPoint() {
    if (userLoc) return userLoc;
    return [map.getCenter().lat, map.getCenter().lng];
  }
  function renderList() {
    var ref = refPoint();
    var sorted = visible.map(function (c) { return { c: c, d: C.distanceKm(ref, c.latlng) }; })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, 25);
    els.head.innerHTML =
      '<h2>' + (userLoc ? 'Paling dekat denganmu' : 'Terdekat dari tengah peta') + '</h2>' +
      '<p>' + (userLoc ? 'Diurutkan dari lokasimu. ' : 'Izinkan lokasi agar daftar mengikuti posisimu. ') + 'Klik titik di peta untuk lihat detail.</p>' +
      (userLoc ? '' : '<button class="btn small locate" type="button" id="btn-locate">Pakai lokasiku</button>');
    var b = document.getElementById('btn-locate');
    if (b) b.addEventListener('click', function () { locateUser(true); });

    if (!sorted.length) {
      els.body.innerHTML = '<div class="empty"><p><strong>Belum ada cafe yang cocok.</strong></p><p>Coba longgarkan filter atau tekan “Reset filter”.</p></div>';
      return;
    }
    els.body.innerHTML = sorted.map(function (o, i) {
      var p = o.c.p;
      return '<button class="cafe-item" type="button" data-i="' + cafes.indexOf(o.c) + '">' +
        '<p class="name">' + esc(p.title) + '</p>' +
        '<p class="meta"><span class="tag">' + esc(o.c.cat) + '</span>' +
        '<span class="tag y">★ ' + (o.c.rating ? o.c.rating.toFixed(1) : '–') + '</span>' +
        '<span class="tag">' + fmtKm(o.d) + '</span></p>' +
        '<p class="addr">' + esc(p.address || '') + '</p>' +
        '</button>';
    }).join('');
    Array.prototype.forEach.call(els.body.querySelectorAll('.cafe-item'), function (btn) {
      var cafe = cafes[Number(btn.getAttribute('data-i'))];
      btn.addEventListener('click', function () { selectCafe(cafe, true); });
      btn.addEventListener('mouseenter', function () { cafe.marker.openTooltip(); });
      btn.addEventListener('mouseleave', function () { cafe.marker.closeTooltip(); });
    });
  }
  function fmtKm(d) { return d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1).replace('.', ',') + ' km'; }

  var moveTimer;
  map.on('moveend', function () {
    if (selected || userLoc || !cafes.length) return;
    clearTimeout(moveTimer);
    moveTimer = setTimeout(renderList, 250);
  });

  // ---------- Panel kanan: detail ----------
  function selectCafe(cafe, fly) {
    if (selected && selected !== cafe) {
      selected.marker.setStyle(restStyle(selected));
      if (visible.indexOf(selected) === -1) cafeLayer.removeLayer(selected.marker);
    }
    selected = cafe;
    var r = radiusFor(map.getZoom());
    cafe.marker.setStyle({ stroke: true, color: '#000500', weight: 4, radius: r + 4 });
    cafe.marker.bringToFront();
    if (fly) map.flyTo(cafe.latlng, Math.max(map.getZoom(), 16), { duration: 0.8 });
    renderDetail(cafe);
  }
  function clearSelection() {
    if (selected) {
      selected.marker.setStyle(restStyle(selected));
      if (visible.indexOf(selected) === -1) cafeLayer.removeLayer(selected.marker);
    }
    selected = null;
    renderList();
  }

  function row(label, html) {
    return '<div class="row"><span class="label">' + esc(label) + '</span>' + html + '</div>';
  }
  function stars(r) {
    var full = Math.round(r);
    var s = '';
    for (var i = 0; i < 5; i++) s += i < full ? '★' : '☆';
    return s;
  }

  function renderDetail(cafe) {
    var p = cafe.p;
    var price = C.priceText(p);
    var wifi = C.wifiText(p.ketersediaan_wifi);
    var week = C.weeklyHours(p.open_hours);
    var now = C.openNow(p.open_hours);
    var todayIdx = (new Date().getDay() + 6) % 7;
    var peak = C.peakText(p);
    var social = C.safeUrl(p.link_social_media);
    var sumber = C.safeUrl(p.link_sumber);
    var gmaps = p.place_id
      ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.title || '') + '&query_place_id=' + encodeURIComponent(p.place_id)
      : 'https://www.google.com/maps/search/?api=1&query=' + cafe.latlng[0] + ',' + cafe.latlng[1];

    els.head.innerHTML =
      '<button class="btn small" type="button" id="btn-back">← Kembali ke daftar</button>';
    document.getElementById('btn-back').addEventListener('click', clearSelection);

    var hoursHtml = week
      ? '<table class="hours"><tbody>' + week.map(function (d, i) {
          return '<tr' + (i === todayIdx ? ' class="today"' : '') + '><td>' + d.label + (i === todayIdx ? ' (hari ini)' : '') + '</td><td>' + esc(d.text) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="muted">Jam buka belum tersedia</p>';
    var badge = now === null ? '' : '<span class="open-badge ' + (now ? 'on' : 'off') + '">' + (now ? 'BUKA SEKARANG' : 'SEDANG TUTUP') + '</span>';

    var links = [];
    if (social) links.push('<a class="btn small yellow" href="' + esc(social) + '" target="_blank" rel="noopener">Media sosial ↗</a>');
    links.push('<a class="btn small" href="' + esc(gmaps) + '" target="_blank" rel="noopener">Buka di Google Maps ↗</a>');

    els.body.innerHTML =
      '<article class="detail">' +
      '<div><p class="meta" style="margin:0 0 6px;display:flex;gap:6px;flex-wrap:wrap"><span class="tag y">' + esc(cafe.cat) + '</span><span class="tag">' + esc(p.kota_kabupaten || '') + '</span></p>' +
      '<h3>' + esc(p.title) + '</h3></div>' +
      row('Alamat', '<p>' + esc(p.address || 'Belum tersedia') + '</p>') +
      '<div class="two">' +
        row('Rating', '<p class="rating-big">' + (cafe.rating ? cafe.rating.toFixed(1) : '–') + ' <span class="stars" aria-hidden="true">' + stars(cafe.rating) + '</span></p><p class="muted">' + (Number(p.review_count) || 0).toLocaleString('id-ID') + ' ulasan</p>') +
        row('WiFi', '<p class="rating-big" style="font-size:17px">' + (wifi ? esc(wifi) : '<span class="muted">Belum ada info</span>') + '</p>') +
      '</div>' +
      row('Kisaran harga', '<p><strong>' + (price ? esc(price) : '<span class="muted">Belum ada info</span>') + '</strong></p>') +
      row('Jam buka', '<p style="margin-bottom:6px">' + badge + '</p>' + hoursHtml) +
      '<div class="two">' +
        row('Hari paling ramai', '<p><strong>' + (peak.day ? esc(peak.day) : '<span class="muted">Belum ada data</span>') + '</strong></p>') +
        row('Jam paling ramai', '<p><strong>' + (peak.hour ? esc(peak.hour) : '<span class="muted">Belum ada data</span>') + '</strong></p>') +
      '</div>' +
      row('Catatan', '<p>' + (p.catatan ? esc(p.catatan) : '<span class="muted">Tidak ada catatan</span>') + '</p>') +
      row('Informasi tambahan', sumber
        ? '<p><a href="' + esc(sumber) + '" target="_blank" rel="noopener">Lihat informasi tambahan (menu, foto, dll.) ↗</a></p>'
        : '<p class="muted">Belum tersedia</p>') +
      '<div class="links">' + links.join('') + '</div>' +
      '</article>';
    els.body.scrollTop = 0;
  }

  // ---------- Lokasi pengguna ----------
  function locateUser(userAsked, cb) {
    if (!navigator.geolocation) { if (userAsked) alert('Browser ini tidak mendukung lokasi.'); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      userLoc = [pos.coords.latitude, pos.coords.longitude];
      if (userMarker) map.removeLayer(userMarker);
      userMarker = L.marker(userLoc, {
        icon: L.divIcon({ className: '', html: '<div class="user-dot" title="Lokasimu"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
        keyboard: false, zIndexOffset: 1000
      }).addTo(map).bindTooltip('Kamu di sini', { direction: 'top', offset: [0, -10] });
      if (userAsked && !chips.near) map.setView(userLoc, 14);
      if (cb) cb(true);
      if (!selected) renderList();
    }, function () {
      if (userAsked) alert('Lokasi tidak diizinkan. Daftar akan diurutkan dari tengah peta.');
      if (cb) cb(false);
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  // ---------- Kapsul (auto-klik filter) ----------
  function setChip(name, on) {
    var b = document.querySelector('[data-chip="' + name + '"]');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-chip]'), function (btn) {
    btn.addEventListener('click', function () {
      var name = btn.getAttribute('data-chip');
      var on = btn.getAttribute('aria-pressed') !== 'true';
      if (name === 'rating45') { els.rating.value = on ? '4.5' : ''; setChip(name, on); applyFilters(true); return; }
      if (name === 'wifi') { els.wifi.value = on ? 'Ada' : ''; setChip(name, on); applyFilters(true); return; }
      if (name === 'near') {
        if (!on) { chips.near = false; setChip(name, false); if (userCircle) map.removeLayer(userCircle); applyFilters(true); return; }
        var go = function () {
          chips.near = true; setChip(name, true);
          if (userCircle) map.removeLayer(userCircle);
          userCircle = L.circle(userLoc, { radius: NEAR_KM * 1000, color: '#000500', weight: 2, dashArray: '6,6', fill: false, interactive: false }).addTo(map);
          applyFilters(true);
        };
        if (userLoc) go(); else locateUser(true, function (ok) { if (ok) go(); });
        return;
      }
      chips[name] = on; setChip(name, on); applyFilters(true);
    });
  });

  // sinkron select ↔ kapsul
  els.rating.addEventListener('change', function () { setChip('rating45', els.rating.value === '4.5'); applyFilters(true); });
  els.wifi.addEventListener('change', function () { setChip('wifi', els.wifi.value === 'Ada'); applyFilters(true); });
  [els.kota, els.cat, els.price].forEach(function (el) { el.addEventListener('change', function () { applyFilters(true); }); });
  var qTimer;
  els.q.addEventListener('input', function () { clearTimeout(qTimer); qTimer = setTimeout(function () { applyFilters(true); }, 250); });

  document.getElementById('reset').addEventListener('click', function () {
    els.kota.value = ''; els.q.value = ''; els.cat.value = ''; els.rating.value = ''; els.price.value = ''; els.wifi.value = '';
    chips = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-chip]'), function (b) { b.setAttribute('aria-pressed', 'false'); });
    if (userCircle) { map.removeLayer(userCircle); userCircle = null; }
    if (selected) clearSelection();
    applyFilters(true);
  });
  document.getElementById('btn-home').addEventListener('click', fitVisible);

  // Esc menutup detail
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && selected && document.activeElement && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) clearSelection();
  });

  // panel awal saat memuat
  els.head.innerHTML = '<h2>Terdekat</h2><p>Memuat daftar cafe…</p>';
})();
