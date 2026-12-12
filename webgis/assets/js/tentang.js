/* CafeYuk! — halaman Tentang Projek: 3 peta kepadatan (zoom saja, tanpa pop-up) */
(function () {
  'use strict';
  var C = window.CafeCore;
  var esc = C.escapeHtml;
  var wrap = document.getElementById('maps');

  // Legenda mengikuti layout peta asli (layout_peta/): judul kelompok, urutan,
  // simbol kotak untuk batas wilayah, dan angka kelas yang dibulatkan.
  function legendHtml(region) {
    var pts = region.points.map(function (c) {
      var border = region.pointStroke.stroke ? '1px solid ' + region.pointStroke.color : '0';
      return '<li><span class="sw-dot" style="background:' + c.fill + ';border:' + border + '"></span>' + Math.round(c.lo) + ' - ' + Math.round(c.hi) + '</li>';
    }).join('');
    var batas =
      '<li><span class="sw-box" style="border:1.5px solid ' + region.kota.color + '"></span>Batas Kota/Kabupaten</li>' +
      '<li><span class="sw-box" style="border:1.5px dashed ' + region.kec.color + '"></span>Batas Kecamatan</li>';
    var dens = region.density.map(function (d) {
      return '<li><span class="sw-poly" style="background:' + d[2] + '"></span>' + Math.round(d[0]) + ' - ' + Math.round(d[1]) + '</li>';
    }).join('');
    return '<div class="box legend">' +
      '<h3>' + esc(region.name) + '</h3>' +
      '<p class="sub">Bagian ' + esc(region.area) + '</p>' +
      '<div class="legend-group"><span class="label">Cafe berdasarkan jumlah reviewers</span><ul class="legend-list">' + pts + batas + '</ul></div>' +
      '<div class="legend-group"><span class="label">Kepadatan Cafe per Kelurahan</span><ul class="legend-list">' + dens + '</ul></div>' +
      '</div>';
  }

  ['peta1', 'peta2', 'peta3'].forEach(function (id) {
    var region = C.REGIONS[id];
    var row = document.createElement('div');
    row.className = 'map-row';
    row.innerHTML =
      '<div class="box mini-map-box">' +
        '<div class="mini-map" id="map-' + id + '" role="region" aria-label="' + esc(region.name + ': ' + region.area) + '"></div>' +
        '<span class="map-badge">' + esc(region.name) + '</span>' +
        '<div class="map-loading"><div class="loader-cup" aria-hidden="true"></div><span>Memuat ' + esc(region.name) + '…</span></div>' +
      '</div>' + legendHtml(region);
    wrap.appendChild(row);

    var started = false;
    function start() {
      if (started) return; started = true;
      var map = L.map('map-' + id, { zoomControl: true, minZoom: 7, maxZoom: 18, scrollWheelZoom: true });
      map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
      map.setView([-3, 115.3], 8);
      var renderer = L.canvas({ padding: 0.3 });
      C.loadRegion(id).then(function (data) {
        C.addBaseLayers(map, region, data, { renderer: renderer });
        var pts = L.geoJSON(data.points, {
          interactive: false,
          pointToLayer: function (f, latlng) {
            var o = { renderer: renderer, radius: 3.2, fill: true, fillOpacity: 1, opacity: 1, interactive: false,
              fillColor: C.pointFill(f.properties.review_count, region), stroke: region.pointStroke.stroke };
            if (o.stroke) { o.color = region.pointStroke.color; o.weight = region.pointStroke.weight; }
            return L.circleMarker(latlng, o);
          }
        }).addTo(map);
        // pusatkan ke batas kota/kabupaten yang memuat cafe
        var kalsel = (data.kota && data.kota.features || []).filter(function (f) {
          return /Kalimantan/i.test(f.properties.NAME_1 || '');
        });
        var b = kalsel.length ? L.geoJSON({ type: 'FeatureCollection', features: kalsel }).getBounds() : pts.getBounds();
        map.fitBounds(b, { padding: [10, 10] });
        row.querySelector('.map-loading').hidden = true;
      }).catch(function () {
        row.querySelector('.map-loading span').textContent = 'Maaf, peta gagal dimuat.';
      });
    }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); start(); }
      }, { rootMargin: '300px' });
      io.observe(row);
    } else { start(); }
  });
})();
