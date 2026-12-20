// Optional Smart Onboarding Wizard + Interactive Google/Satellite Aerial Map Land Picker
// Zero-build ES Module; lazy-loads Leaflet 1.9.4 only when the user chooses Garden / Satellite Map!

import { createPlanFromOnboarding, createBlankPlan } from './state.js';

let leafletPromise = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);

    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
    s.onload = () => resolve(window.L);
    s.onerror = () => reject(new Error('کتابخانه نقشه بارگذاری نشد.'));
    document.head.appendChild(s);
  });
  return leafletPromise;
}

// WebMercator helpers (exact meter projection at any latitude)
const R_EARTH = 6378137;
function latLngToMercator(lat, lng) {
  const x = (lng * Math.PI / 180) * R_EARTH;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * R_EARTH;
  return { x, y };
}
function latLngToTileFloat(lat, lng, z) {
  const n = Math.pow(2, z);
  const x = ((lng + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

function getApiOrigin() {
  if (typeof window !== 'undefined' && !window.location.hostname.endsWith('github.io') && window.location.protocol !== 'file:') {
    return '';
  }
  return 'https://home-studio-3d.vercel.app';
}

function getTileProxyBase() {
  return `${getApiOrigin()}/api/map-tile`;
}

function isPointInPoly(px, py, poly) {
  if (!poly || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

async function analyzeAerialWithAI(groundDataUrl, polygonMeters, w, h) {
  if (!groundDataUrl) return null;
  try {
    // Draw the bright orange property boundary onto an 800px copy so Gemini Vision sees the exact land limits!
    const img = await loadImg(groundDataUrl);
    const maxDim = 800;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);

    if (polygonMeters && polygonMeters.length >= 3) {
      g.strokeStyle = '#ff6b00';
      g.lineWidth = 4;
      g.beginPath();
      polygonMeters.forEach((pt, idx) => {
        const px = (pt.x / w) * c.width;
        const py = (pt.y / h) * c.height;
        if (idx === 0) g.moveTo(px, py); else g.lineTo(px, py);
      });
      g.closePath();
      g.stroke();
    }

    const b64 = c.toDataURL('image/jpeg', 0.84).split(',')[1];
    const r = await fetch(`${getApiOrigin()}/api/analyze-land`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: b64, widthM: w, heightM: h })
    });
    const json = await r.json().catch(() => null);
    if (!json || !json.ok) return null;

    const detectedItems = (json.items || [])
      .map(it => ({
        type: it.type,
        name: it.name,
        x: it.nx * w,
        y: it.ny * h,
        w: it.nw * w,
        h: it.nh * h,
        angle: it.angle || 0
      }))
      .filter(it => isPointInPoly(it.x, it.y, polygonMeters));

    const detectedWalls = (json.walls || []).map(wl => ({
      name: wl.name,
      x1: wl.nx1 * w, y1: wl.ny1 * h,
      x2: wl.nx2 * w, y2: wl.ny2 * h
    }));

    return { groundType: json.groundType || 'grass', detectedItems, detectedWalls };
  } catch {
    return null;
  }
}

function computePolygonMeters(latLngs) {
  if (!latLngs || latLngs.length < 3) return null;
  const avgLat = latLngs.reduce((s, p) => s + p.lat, 0) / latLngs.length;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);

  // Convert to real ground meters (east = +x, south = +y to match 2D canvas!)
  const raw = latLngs.map(p => {
    const m = latLngToMercator(p.lat, p.lng);
    return { x: m.x * cosLat, y: -m.y * cosLat, lat: p.lat, lng: p.lng };
  });

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of raw) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const rawW = Math.max(2, maxX - minX);
  const rawH = Math.max(2, maxY - minY);
  const padX = Math.max(2, rawW * 0.14);
  const padY = Math.max(2, rawH * 0.14);

  const w = +(rawW + padX * 2).toFixed(2);
  const h = +(rawH + padY * 2).toFixed(2);

  const polygonMeters = raw.map(p => ({
    x: +(p.x - minX + padX).toFixed(2),
    y: +(p.y - minY + padY).toFixed(2)
  }));

  // Shoelace formula for exact area in m²
  let area2 = 0;
  for (let i = 0; i < polygonMeters.length; i++) {
    const a = polygonMeters[i];
    const b = polygonMeters[(i + 1) % polygonMeters.length];
    area2 += (a.x * b.y - b.x * a.y);
  }
  const areaSqm = Math.abs(area2) / 2;

  // Lat/Lng bounding box including padding (for exact satellite tile stitching!)
  const minLat = Math.min(...latLngs.map(p => p.lat));
  const maxLat = Math.max(...latLngs.map(p => p.lat));
  const minLng = Math.min(...latLngs.map(p => p.lng));
  const maxLng = Math.max(...latLngs.map(p => p.lng));
  const dLat = (maxLat - minLat) * 0.14 || 0.0001;
  const dLng = (maxLng - minLng) * 0.14 || 0.0001;

  return {
    w, h, areaSqm, polygonMeters,
    bounds: {
      north: maxLat + dLat,
      south: minLat - dLat,
      west: minLng - dLng,
      east: maxLng + dLng
    },
    centerLat: avgLat,
    centerLng: latLngs.reduce((s, p) => s + p.lng, 0) / latLngs.length
  };
}

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function stitchSatelliteGround(bounds, targetW, targetH, src = 'google') {
  // Use Ultra-HD zoom (up to z=20!) with 512x512 Google Earth Retina tiles (scale=2) for crystal-clear aerial detail!
  let z = 20;
  while (z > 15) {
    const nw = latLngToTileFloat(bounds.north, bounds.west, z);
    const se = latLngToTileFloat(bounds.south, bounds.east, z);
    const txSpan = Math.ceil(se.x) - Math.floor(nw.x);
    const tySpan = Math.ceil(se.y) - Math.floor(nw.y);
    if (txSpan <= 6 && tySpan <= 6) break;
    z--;
  }

  const nw = latLngToTileFloat(bounds.north, bounds.west, z);
  const se = latLngToTileFloat(bounds.south, bounds.east, z);
  const xStart = Math.floor(nw.x);
  const xEnd = Math.floor(se.x);
  const yStart = Math.floor(nw.y);
  const yEnd = Math.floor(se.y);

  const tilesX = xEnd - xStart + 1;
  const tilesY = yEnd - yStart + 1;
  const tilePx = 512; // Google Earth HD scale=2 tile size!

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = tilesX * tilePx;
  fullCanvas.height = tilesY * tilePx;
  const fctx = fullCanvas.getContext('2d');
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = 'high';
  fctx.fillStyle = '#3f573a';
  fctx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);

  const proxyBase = getTileProxyBase();
  const jobs = [];
  for (let tx = xStart; tx <= xEnd; tx++) {
    for (let ty = yStart; ty <= yEnd; ty++) {
      const url = `${proxyBase}?z=${z}&x=${tx}&y=${ty}&src=${src}`;
      jobs.push(
        loadImg(url)
          .then(img => fctx.drawImage(img, (tx - xStart) * tilePx, (ty - yStart) * tilePx, tilePx, tilePx))
          .catch(() => {})
      );
    }
  }
  await Promise.all(jobs);

  // Crop to exact bounding box & output crisp Ultra-HD 2K (2048px) JPEG!
  const cropX = (nw.x - xStart) * tilePx;
  const cropY = (nw.y - yStart) * tilePx;
  const cropW = Math.max(32, (se.x - nw.x) * tilePx);
  const cropH = Math.max(32, (se.y - nw.y) * tilePx);

  const maxDim = 2048;
  const aspect = targetW / targetH;
  const outW = aspect >= 1 ? maxDim : Math.max(512, Math.round(maxDim * aspect));
  const outH = aspect >= 1 ? Math.max(512, Math.round(maxDim / aspect)) : maxDim;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.filter = 'contrast(1.06) saturate(1.08)';
  octx.drawImage(fullCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
  return outCanvas.toDataURL('image/jpeg', 0.92);
}

// Parse Google Maps URL or "lat, lng" directly without needing network geocoding
function parseCoordsOrGoogleMapsUrl(q) {
  const s = (q || '').trim();
  const atMatch = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
  const qMatch = s.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (qMatch) return { lat: parseFloat(qMatch[1]), lng: parseFloat(qMatch[2]) };
  const rawMatch = s.match(/^(-?\d+\.\d+)\s*[,،\s]\s*(-?\d+\.\d+)$/);
  if (rawMatch) return { lat: parseFloat(rawMatch[1]), lng: parseFloat(rawMatch[2]) };
  return null;
}

export function initOnboarding({ onCreatePlan, onClose, showToast }) {
  let step = 1;
  let spaceType = 'apartment';
  let map = null;
  let mapSource = 'google';
  let tileLayer = null;
  let polyPoints = [];
  let polyLayer = null;
  let markerGroup = null;

  const modal = document.getElementById('modalOnboarding');
  if (!modal) return { open: () => {} };

  const step1El = document.getElementById('obStep1');
  const step2InteriorEl = document.getElementById('obStep2Interior');
  const step2MapEl = document.getElementById('obStep2Map');
  const step3El = document.getElementById('obStep3');
  const btnPrev = document.getElementById('obBtnPrev');
  const btnNext = document.getElementById('obBtnNext');
  const btnFinish = document.getElementById('obBtnFinish');
  const stepBadge = document.getElementById('obStepBadge');
  const mapStatsEl = document.getElementById('obMapStats');

  function updateStepUI() {
    step1El.style.display = step === 1 ? 'flex' : 'none';
    step2InteriorEl.style.display = (step === 2 && spaceType !== 'garden') ? 'flex' : 'none';
    step2MapEl.style.display = (step === 2 && spaceType === 'garden') ? 'flex' : 'none';
    step3El.style.display = step === 3 ? 'flex' : 'none';

    const gardenExtrasWrap = document.getElementById('obGardenExtras');
    if (gardenExtrasWrap) gardenExtrasWrap.style.display = spaceType === 'garden' ? 'flex' : 'none';

    stepBadge.textContent = `مرحله ${step} از ۳ (اختیاری)`;
    btnPrev.style.display = step > 1 ? 'inline-flex' : 'none';
    btnNext.style.display = step < 3 ? 'inline-flex' : 'none';
    btnFinish.style.display = step === 3 ? 'inline-flex' : 'none';

    if (step === 2 && spaceType === 'garden') {
      ensureMapReady();
    }
  }

  function updateMapOverlay() {
    if (!map || !window.L) return;
    if (polyLayer) { map.removeLayer(polyLayer); polyLayer = null; }
    if (markerGroup) { map.removeLayer(markerGroup); markerGroup = null; }

    markerGroup = window.L.layerGroup().addTo(map);
    polyPoints.forEach((pt, idx) => {
      const icon = window.L.divIcon({
        className: 'ob-map-dot',
        html: `<span>${idx + 1}</span>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });
      window.L.marker([pt.lat, pt.lng], { icon }).addTo(markerGroup);
    });

    if (polyPoints.length >= 2) {
      polyLayer = window.L.polygon(polyPoints.map(p => [p.lat, p.lng]), {
        color: '#ff6b35',
        weight: 3,
        fillColor: '#ff6b35',
        fillOpacity: 0.22
      }).addTo(map);
    }

    if (polyPoints.length >= 3) {
      const m = computePolygonMeters(polyPoints);
      mapStatsEl.innerHTML = `✅ زمین انتخاب شد: <b>${Math.round(m.areaSqm).toLocaleString('fa-IR')} متر مربع</b> (${m.w}×${m.h} متر) — ${polyPoints.length} گوشه`;
      mapStatsEl.style.color = 'var(--accent)';
    } else {
      mapStatsEl.textContent = `روی گوشه‌های زمین در عکس ماهواره‌ای ضربه بزنید (${polyPoints.length} از حداقل ۳ گوشه)`;
      mapStatsEl.style.color = 'var(--muted)';
    }
  }

  function setTileSource(src) {
    mapSource = src;
    if (!map || !window.L) return;
    if (tileLayer) map.removeLayer(tileLayer);
    const url = src === 'esri'
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://mt{s}.google.com/vt/lyrs=y&hl=fa&scale=2&x={x}&y={y}&z={z}';
    tileLayer = window.L.tileLayer(url, {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 21,
      maxNativeZoom: 20,
      detectRetina: true,
      attribution: ''
    }).addTo(map);
  }

  async function ensureMapReady() {
    const container = document.getElementById('obMapCanvas');
    if (!container) return;
    if (map) {
      setTimeout(() => map.invalidateSize(), 120);
      return;
    }
    mapStatsEl.textContent = 'در حال بارگذاری نقشه ماهواره‌ای...';
    try {
      const L = await loadLeaflet();
      map = L.map(container, { zoomControl: true, attributionControl: false }).setView([35.955, 50.835], 16);
      setTileSource('google');
      map.on('click', e => {
        polyPoints.push({ lat: e.latlng.lat, lng: e.latlng.lng });
        updateMapOverlay();
      });
      updateMapOverlay();
      setTimeout(() => map.invalidateSize(), 150);
    } catch (err) {
      mapStatsEl.textContent = 'خطا در لود نقشه: ' + err.message;
    }
  }

  // Space type cards
  modal.querySelectorAll('[data-ob-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      modal.querySelectorAll('[data-ob-type]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      spaceType = btn.dataset.obType;
      if (spaceType === 'blank') {
        const blank = createBlankPlan('نقشه خام جدید');
        onCreatePlan(blank);
        onClose();
        return;
      }
      // Smart default dimensions per type
      const wIn = document.getElementById('obW');
      const hIn = document.getElementById('obH');
      if (spaceType === 'villa') { wIn.value = '8'; hIn.value = '12'; }
      else if (spaceType === 'office') { wIn.value = '6'; hIn.value = '9'; }
      else { wIn.value = '5'; hIn.value = '10'; }
    });
  });

  // Quick size presets
  modal.querySelectorAll('[data-ob-size]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [w, h] = btn.dataset.obSize.split('x');
      document.getElementById('obW').value = w;
      document.getElementById('obH').value = h;
    });
  });

  // Map search (supports Google Maps links, lat/lng, or Persian/English city names!)
  async function runMapSearch() {
    const q = document.getElementById('obMapSearch').value.trim();
    if (!q || !map) return;
    const direct = parseCoordsOrGoogleMapsUrl(q);
    if (direct) {
      map.setView([direct.lat, direct.lng], 18);
      if (showToast) showToast('موقعیت روی نقشه پیدا شد ✅');
      return;
    }
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
      const arr = await r.json();
      if (arr && arr[0]) {
        map.setView([parseFloat(arr[0].lat), parseFloat(arr[0].lon)], 16);
        if (showToast) showToast(`نمایش ${arr[0].display_name.split(',')[0]} ✅`);
      } else if (showToast) {
        showToast('مکان پیدا نشد؛ می‌توانید لینک Google Maps یا مختصات وارد کنید.');
      }
    } catch {
      if (showToast) showToast('جستجو ناموفق بود؛ مختصات یا لینک گوگل‌مپ را پیست کنید.');
    }
  }
  document.getElementById('obMapSearchBtn').onclick = runMapSearch;
  document.getElementById('obMapSearch').addEventListener('keydown', e => { if (e.key === 'Enter') runMapSearch(); });

  // GPS locate
  document.getElementById('obMapGps').onclick = () => {
    if (!navigator.geolocation || !map) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        map.setView([pos.coords.latitude, pos.coords.longitude], 18);
        if (showToast) showToast('موقعیت فعلی شما پیدا شد 📍');
      },
      () => { if (showToast) showToast('دسترسی به موقعیت مکانی داده نشد.'); }
    );
  };

  // Switch satellite layer (Google vs Esri)
  document.getElementById('obMapLayerToggle').onclick = () => {
    const next = mapSource === 'google' ? 'esri' : 'google';
    setTileSource(next);
    document.getElementById('obMapLayerToggle').textContent = next === 'google' ? '🛰️ ماهواره Google' : '🛰️ ماهواره Esri';
  };

  // Quick sample rectangle in current map view
  document.getElementById('obMapRect').onclick = () => {
    if (!map) return;
    const c = map.getCenter();
    const dLat = 0.00018;
    const dLng = 0.00022;
    polyPoints = [
      { lat: c.lat + dLat, lng: c.lng - dLng },
      { lat: c.lat + dLat, lng: c.lng + dLng },
      { lat: c.lat - dLat, lng: c.lng + dLng },
      { lat: c.lat - dLat, lng: c.lng - dLng }
    ];
    updateMapOverlay();
  };

  document.getElementById('obMapUndo').onclick = () => { polyPoints.pop(); updateMapOverlay(); };
  document.getElementById('obMapClear').onclick = () => { polyPoints = []; updateMapOverlay(); };

  // Navigation buttons
  btnPrev.onclick = () => { if (step > 1) { step--; updateStepUI(); } };
  btnNext.onclick = () => {
    if (step === 2 && spaceType === 'garden' && polyPoints.length < 3) {
      if (showToast) showToast('لطفاً حداقل ۳ گوشه از زمین را روی نقشه بزنید (یا دکمه کادر آماده را بزنید).');
      return;
    }
    if (step < 3) { step++; updateStepUI(); }
  };

  // Skip button -> instant blank plan
  document.getElementById('obBtnSkip').onclick = () => {
    onCreatePlan(createBlankPlan('نقشه خام جدید'));
    onClose();
  };

  // Finish & Build Plan!
  btnFinish.onclick = async () => {
    btnFinish.disabled = true;
    const origText = btnFinish.textContent;
    const name = document.getElementById('obProjName').value.trim();

    try {
      if (spaceType === 'garden') {
        btnFinish.textContent = '🛰️ در حال آماده‌سازی عکس هوایی زمین...';
        let m = computePolygonMeters(polyPoints);
        if (!m && map) {
          // If user skipped drawing, use a 25x35m box around map center
          const c = map.getCenter();
          polyPoints = [
            { lat: c.lat + 0.00016, lng: c.lng - 0.00014 },
            { lat: c.lat + 0.00016, lng: c.lng + 0.00014 },
            { lat: c.lat - 0.00016, lng: c.lng + 0.00014 },
            { lat: c.lat - 0.00016, lng: c.lng - 0.00014 }
          ];
          m = computePolygonMeters(polyPoints);
        }
        let groundImage = null;
        if (m && m.bounds) {
          try {
            groundImage = await stitchSatelliteGround(m.bounds, m.w, m.h, mapSource);
          } catch {}
        }

        // Auto-detect real buildings, pools, trees, paths & internal walls from the satellite image via Gemini Vision!
        let aiAnalysis = null;
        const autoDetect = document.getElementById('obAutoDetectLand')?.checked !== false;
        if (autoDetect && groundImage && m) {
          btnFinish.textContent = '🤖 در حال تشخیص درختان، ویلا و استخر و ساخت محیط ۳بعدی...';
          aiAnalysis = await analyzeAerialWithAI(groundImage, m.polygonMeters, m.w, m.h);
        }

        const plan = createPlanFromOnboarding({
          spaceType: 'garden',
          name: name || 'باغ و زمین جدید',
          w: m ? m.w : 25,
          h: m ? m.h : 35,
          ceilingH: 2.4,
          polygonMeters: m ? m.polygonMeters : null,
          groundImage,
          groundType: aiAnalysis?.groundType || 'grass',
          detectedItems: aiAnalysis?.detectedItems || [],
          detectedWalls: aiAnalysis?.detectedWalls || [],
          geoMeta: m ? { centerLat: m.centerLat, centerLng: m.centerLng, areaSqm: Math.round(m.areaSqm) } : null,
          gardenExtras: {
            villa: document.getElementById('obExVilla').checked,
            pool: document.getElementById('obExPool').checked,
            gazebo: document.getElementById('obExGazebo').checked,
            trees: document.getElementById('obExTrees').checked
          }
        });
        onCreatePlan(plan);
        if (showToast && aiAnalysis && aiAnalysis.detectedItems.length > 0) {
          showToast(`🤖 ${aiAnalysis.detectedItems.length} المان واقعی از روی نقشه تشخیص داده و سه‌بعدی شد!`);
        }
        onClose();
      } else {
        const plan = createPlanFromOnboarding({
          spaceType,
          name,
          w: parseFloat(document.getElementById('obW').value) || 5.0,
          h: parseFloat(document.getElementById('obH').value) || 8.0,
          ceilingH: parseFloat(document.getElementById('obCeil').value) || 2.95,
          hasKitchen: document.getElementById('obHasKitchen').checked,
          windowSide: document.getElementById('obWinSide').value,
          starterFurniture: document.getElementById('obStarterFurn').checked
        });
        onCreatePlan(plan);
        onClose();
      }
    } finally {
      btnFinish.disabled = false;
      btnFinish.textContent = origText;
    }
  };

  return {
    open(initialType = 'apartment', initialStep = 1) {
      step = initialStep;
      spaceType = initialType;
      polyPoints = [];
      modal.querySelectorAll('[data-ob-type]').forEach(b => b.classList.toggle('active', b.dataset.obType === initialType));
      document.getElementById('obProjName').value = '';
      updateStepUI();
    }
  };
}
