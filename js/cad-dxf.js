// AutoCAD DXF (R12 / ASCII) Importer & Exporter — 100% Client-Side, Zero Dependencies
// Supports LINE, LWPOLYLINE, POLYLINE/VERTEX, ARC (doors), CIRCLE, TEXT & MTEXT

const LAYER_DEFS = [
  { name: 'WALLS',     color: 7 }, // White / Black
  { name: 'DOORS',     color: 1 }, // Red
  { name: 'WINDOWS',   color: 4 }, // Cyan
  { name: 'FURNITURE', color: 3 }, // Green
  { name: 'RUGS',      color: 2 }, // Yellow
  { name: 'ZONES',     color: 8 }, // Dark Gray
  { name: 'TEXT',      color: 7 }  // White / Black
];

function fmt(n) {
  return (Math.round((Number(n) || 0) * 1000) / 1000).toFixed(3);
}

function sanitizeAsciiText(str) {
  // DXF R12 TEXT handles ASCII cleanly; keep Unicode as-is (AutoCAD 2007+ reads UTF-8 DXF cleanly)
  return String(str || '').replace(/[\r\n]+/g, ' ').trim();
}

function rotPt(cx, cy, lx, ly, rad) {
  const c = Math.cos(rad), s = Math.sin(rad);
  return { x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
}

// ============================================================================
// 1) EXPORT PLAN -> AUTOCAD DXF (R12 AC1009, METERS, +Y UP)
// ============================================================================
export function exportPlanToDXF(plan) {
  const walls = Array.isArray(plan?.walls) ? plan.walls : [];
  const items = Array.isArray(plan?.items) ? plan.items : [];

  // Compute bounding box so we can flip Y cleanly (AutoCAD +Y is UP, 2D canvas +Y is DOWN)
  let minX = 0, minY = 0, maxX = plan?.room?.w || 5, maxY = plan?.room?.h || 10;
  for (const w of walls) {
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxY = Math.max(maxY, w.y1, w.y2);
  }
  for (const it of items) {
    if (it.visible === false) continue;
    const hw = (it.w || 0) / 2, hh = (it.h || 0) / 2;
    minX = Math.min(minX, it.x - hw);
    maxX = Math.max(maxX, it.x + hw);
    minY = Math.min(minY, it.y - hh);
    maxY = Math.max(maxY, it.y + hh);
  }

  const flipY = y => maxY - y;
  const out = [];
  const pair = (code, val) => { out.push(String(code), String(val)); };

  const addLine = (layer, x1, y1, x2, y2) => {
    pair(0, 'LINE');
    pair(8, layer);
    pair(10, fmt(x1)); pair(20, fmt(flipY(y1))); pair(30, '0.000');
    pair(11, fmt(x2)); pair(21, fmt(flipY(y2))); pair(31, '0.000');
  };

  const addCircle = (layer, cx, cy, r) => {
    pair(0, 'CIRCLE');
    pair(8, layer);
    pair(10, fmt(cx)); pair(20, fmt(flipY(cy))); pair(30, '0.000');
    pair(40, fmt(Math.max(0.02, r)));
  };

  const addArc = (layer, cx, cy, r, startDeg, endDeg) => {
    pair(0, 'ARC');
    pair(8, layer);
    pair(10, fmt(cx)); pair(20, fmt(flipY(cy))); pair(30, '0.000');
    pair(40, fmt(Math.max(0.05, r)));
    pair(50, fmt(((startDeg % 360) + 360) % 360));
    pair(51, fmt(((endDeg % 360) + 360) % 360));
  };

  const addText = (layer, cx, cy, height, text, rotDeg = 0) => {
    const clean = sanitizeAsciiText(text);
    if (!clean) return;
    pair(0, 'TEXT');
    pair(8, layer);
    pair(10, fmt(cx)); pair(20, fmt(flipY(cy))); pair(30, '0.000');
    pair(40, fmt(height));
    pair(1, clean);
    if (rotDeg) pair(50, fmt(rotDeg));
    pair(72, 1); // Horizontal center
    pair(73, 2); // Vertical middle
    pair(11, fmt(cx)); pair(21, fmt(flipY(cy))); pair(31, '0.000');
  };

  const addRotRect = (layer, cx, cy, w, h, angleDeg = 0) => {
    const rad = (angleDeg * Math.PI) / 180;
    const hw = w / 2, hh = h / 2;
    const p1 = rotPt(cx, cy, -hw, -hh, rad);
    const p2 = rotPt(cx, cy,  hw, -hh, rad);
    const p3 = rotPt(cx, cy,  hw,  hh, rad);
    const p4 = rotPt(cx, cy, -hw,  hh, rad);
    addLine(layer, p1.x, p1.y, p2.x, p2.y);
    addLine(layer, p2.x, p2.y, p3.x, p3.y);
    addLine(layer, p3.x, p3.y, p4.x, p4.y);
    addLine(layer, p4.x, p4.y, p1.x, p1.y);
  };

  // --- HEADER SECTION ---
  pair(0, 'SECTION'); pair(2, 'HEADER');
  pair(9, '$ACADVER'); pair(1, 'AC1009'); // AutoCAD R12 (universal compatibility)
  pair(9, '$INSUNITS'); pair(70, 6);     // 6 = Meters
  pair(9, '$EXTMIN'); pair(10, fmt(minX)); pair(20, fmt(0)); pair(30, '0.000');
  pair(9, '$EXTMAX'); pair(10, fmt(maxX)); pair(20, fmt(maxY - minY)); pair(30, '0.000');
  pair(0, 'ENDSEC');

  // --- TABLES SECTION (Layers) ---
  pair(0, 'SECTION'); pair(2, 'TABLES');
  pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, LAYER_DEFS.length);
  for (const lyr of LAYER_DEFS) {
    pair(0, 'LAYER');
    pair(2, lyr.name);
    pair(70, 0);
    pair(62, lyr.color);
    pair(6, 'CONTINUOUS');
  }
  pair(0, 'ENDTAB');
  pair(0, 'ENDSEC');

  // --- ENTITIES SECTION ---
  pair(0, 'SECTION'); pair(2, 'ENTITIES');

  // 1) Walls (Architectural double-line thickness + length annotation)
  for (const w of walls) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.02) continue;
    const halfT = (w.thickness || 0.18) / 2;
    const nx = (-dy / len) * halfT;
    const ny = (dx / len) * halfT;

    const a1 = { x: w.x1 + nx, y: w.y1 + ny };
    const a2 = { x: w.x2 + nx, y: w.y2 + ny };
    const b2 = { x: w.x2 - nx, y: w.y2 - ny };
    const b1 = { x: w.x1 - nx, y: w.y1 - ny };

    addLine('WALLS', a1.x, a1.y, a2.x, a2.y);
    addLine('WALLS', a2.x, a2.y, b2.x, b2.y);
    addLine('WALLS', b2.x, b2.y, b1.x, b1.y);
    addLine('WALLS', b1.x, b1.y, a1.x, a1.y);

    if (len >= 0.5) {
      const mx = (w.x1 + w.x2) / 2 + nx * 2.2;
      const my = (w.y1 + w.y2) / 2 + ny * 2.2;
      addText('TEXT', mx, my, 0.14, `${len.toFixed(2)}m`);
    }
  }

  // 2) Items (Zones, Doors, Windows, Rugs, Furniture, Garden elements)
  for (const it of items) {
    if (it.visible === false) continue;
    const ang = it.angle || 0;

    if (it.type.startsWith('zone-')) {
      addRotRect('ZONES', it.x, it.y, it.w, it.h, ang);
      addText('TEXT', it.x, it.y, 0.22, it.name);
    } else if (it.type === 'door') {
      const leaf = Math.max(it.w, it.h, 0.75);
      const rad = (ang * Math.PI) / 180;
      const hinge = rotPt(it.x, it.y, -leaf / 2, 0, rad);
      const tipOpen = rotPt(it.x, it.y, -leaf / 2, -leaf, rad);
      addLine('DOORS', hinge.x, hinge.y, tipOpen.x, tipOpen.y);
      // DXF angles are CCW from +X in flipped Y space
      const cadBase = -ang;
      addArc('DOORS', hinge.x, hinge.y, leaf, cadBase, cadBase + 90);
    } else if (it.type === 'glass-door' || it.type === 'glass-wall') {
      addRotRect('DOORS', it.x, it.y, it.w, it.h, ang);
      if (it.id === 'entry-door') addText('TEXT', it.x, it.y - 0.3, 0.15, it.name);
    } else if (it.type === 'window' || it.type === 'window-terrace') {
      addRotRect('WINDOWS', it.x, it.y, it.w, it.h, ang);
      const rad = (ang * Math.PI) / 180;
      if (it.h >= it.w) {
        const p1 = rotPt(it.x, it.y, 0, -it.h / 2, rad);
        const p2 = rotPt(it.x, it.y, 0,  it.h / 2, rad);
        addLine('WINDOWS', p1.x, p1.y, p2.x, p2.y);
      } else {
        const p1 = rotPt(it.x, it.y, -it.w / 2, 0, rad);
        const p2 = rotPt(it.x, it.y,  it.w / 2, 0, rad);
        addLine('WINDOWS', p1.x, p1.y, p2.x, p2.y);
      }
    } else if (it.type === 'rug') {
      addRotRect('RUGS', it.x, it.y, it.w, it.h, ang);
      addText('TEXT', it.x, it.y, 0.16, `${it.name} (${it.w.toFixed(1)}x${it.h.toFixed(1)}m)`);
    } else if (['stool', 'plant', 'lamp', 'tree'].includes(it.type)) {
      addCircle('FURNITURE', it.x, it.y, Math.min(it.w, it.h) / 2);
    } else if (it.type === 'label') {
      addText('TEXT', it.x, it.y, 0.20, it.name);
    } else {
      addRotRect('FURNITURE', it.x, it.y, it.w, it.h, ang);
      if (it.w >= 0.7 || it.h >= 0.7) {
        addText('TEXT', it.x, it.y, 0.14, it.name);
      }
    }
  }

  pair(0, 'ENDSEC');
  pair(0, 'EOF');

  return out.join('\r\n') + '\r\n';
}

export function downloadDXF(plan) {
  const dxf = exportPlanToDXF(plan);
  const blob = new Blob([dxf], { type: 'application/dxf;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (plan?.name || 'home-plan').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'home-plan';
  a.href = url;
  a.download = `${safeName}.dxf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// 2) IMPORT AUTOCAD DXF -> EDITABLE 2D/3D HOME STUDIO PLAN
// ============================================================================
function cleanMText(raw) {
  return String(raw || '')
    .replace(/\\P/gi, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function insunitsToScale(code) {
  switch (Number(code)) {
    case 1: return { scale: 0.0254, label: 'اینچ (in)' };
    case 2: return { scale: 0.3048, label: 'فوت (ft)' };
    case 4: return { scale: 0.001,  label: 'میلی‌متر (mm)' };
    case 5: return { scale: 0.01,   label: 'سانتی‌متر (cm)' };
    case 6: return { scale: 1.0,    label: 'متر (m)' };
    default: return null;
  }
}

export function parseDXFToPlan(dxfText, filename = 'نقشه AutoCAD', opts = {}) {
  const unitMode = opts.unitMode || 'auto'; // 'auto' | 'm' | 'cm' | 'mm'
  const ceilingH = Math.max(2.2, Math.min(6.0, Number(opts.ceilingH) || 2.95));

  // Normalize lines into (code, value) pairs
  const rawLines = String(dxfText || '').split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    pairs.push({ code, val: rawLines[i + 1].trim() });
  }

  let insunits = 0;
  let section = '';
  const entities = [];

  let i = 0;
  while (i < pairs.length) {
    const { code, val } = pairs[i];
    if (code === 0 && val === 'SECTION') {
      const next = pairs[i + 1];
      section = next && next.code === 2 ? next.val.toUpperCase() : '';
      i += 2;
      continue;
    }
    if (code === 0 && val === 'ENDSEC') {
      section = '';
      i++;
      continue;
    }

    if (section === 'HEADER' && code === 9 && val === '$INSUNITS') {
      const next = pairs[i + 1];
      if (next && next.code === 70) insunits = parseInt(next.val, 10) || 0;
      i += 2;
      continue;
    }

    if (section === 'ENTITIES' && code === 0) {
      const type = val.toUpperCase();
      i++;
      const ent = { type, layer: '0', pts: [] };
      let curX = null;

      if (type === 'POLYLINE') {
        // Read POLYLINE header then VERTEX entries until SEQEND
        let closed = false;
        while (i < pairs.length && !(pairs[i].code === 0)) {
          if (pairs[i].code === 8) ent.layer = pairs[i].val;
          if (pairs[i].code === 70) closed = (parseInt(pairs[i].val, 10) & 1) === 1;
          i++;
        }
        ent.closed = closed;
        while (i < pairs.length) {
          if (pairs[i].code === 0 && pairs[i].val.toUpperCase() === 'SEQEND') {
            i++;
            while (i < pairs.length && pairs[i].code !== 0) i++;
            break;
          }
          if (pairs[i].code === 0 && pairs[i].val.toUpperCase() === 'VERTEX') {
            i++;
            let vx = null, vy = null;
            while (i < pairs.length && pairs[i].code !== 0) {
              if (pairs[i].code === 10) vx = parseFloat(pairs[i].val);
              else if (pairs[i].code === 20) vy = parseFloat(pairs[i].val);
              i++;
            }
            if (vx !== null && vy !== null && !Number.isNaN(vx) && !Number.isNaN(vy)) {
              ent.pts.push({ x: vx, y: vy });
            }
          } else {
            i++;
          }
        }
        if (ent.pts.length >= 2) entities.push(ent);
        continue;
      }

      // Standard single-block entities (LINE, LWPOLYLINE, ARC, CIRCLE, TEXT, MTEXT)
      while (i < pairs.length && pairs[i].code !== 0) {
        const c = pairs[i].code, v = pairs[i].val;
        if (c === 8) ent.layer = v;
        else if (type === 'LWPOLYLINE') {
          if (c === 70) ent.closed = (parseInt(v, 10) & 1) === 1;
          else if (c === 10) curX = parseFloat(v);
          else if (c === 20 && curX !== null) {
            const vy = parseFloat(v);
            if (!Number.isNaN(curX) && !Number.isNaN(vy)) ent.pts.push({ x: curX, y: vy });
            curX = null;
          }
        } else {
          if (c === 10) ent.x1 = parseFloat(v);
          else if (c === 20) ent.y1 = parseFloat(v);
          else if (c === 11) ent.x2 = parseFloat(v);
          else if (c === 21) ent.y2 = parseFloat(v);
          else if (c === 40) ent.r = parseFloat(v);
          else if (c === 50) ent.a1 = parseFloat(v);
          else if (c === 51) ent.a2 = parseFloat(v);
          else if (c === 1 || c === 3) ent.text = (ent.text || '') + v;
        }
        i++;
      }
      entities.push(ent);
      continue;
    }

    i++;
  }

  // Extract raw segments, arcs, circles, labels
  const rawSegs = [];
  const rawArcs = [];
  const rawCircles = [];
  const rawTexts = [];

  for (const e of entities) {
    if (e.type === 'LINE' && Number.isFinite(e.x1) && Number.isFinite(e.y1) && Number.isFinite(e.x2) && Number.isFinite(e.y2)) {
      rawSegs.push({ x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, layer: e.layer });
    } else if ((e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && e.pts.length >= 2) {
      for (let k = 0; k < e.pts.length - 1; k++) {
        rawSegs.push({ x1: e.pts[k].x, y1: e.pts[k].y, x2: e.pts[k + 1].x, y2: e.pts[k + 1].y, layer: e.layer });
      }
      if (e.closed && e.pts.length >= 3) {
        const last = e.pts[e.pts.length - 1], first = e.pts[0];
        rawSegs.push({ x1: last.x, y1: last.y, x2: first.x, y2: first.y, layer: e.layer });
      }
    } else if (e.type === 'ARC' && Number.isFinite(e.x1) && Number.isFinite(e.y1) && Number.isFinite(e.r)) {
      rawArcs.push({ x: e.x1, y: e.y1, r: e.r, a1: e.a1 || 0, a2: e.a2 || 90, layer: e.layer });
    } else if (e.type === 'CIRCLE' && Number.isFinite(e.x1) && Number.isFinite(e.y1) && Number.isFinite(e.r)) {
      rawCircles.push({ x: e.x1, y: e.y1, r: e.r, layer: e.layer });
    } else if ((e.type === 'TEXT' || e.type === 'MTEXT') && Number.isFinite(e.x1) && Number.isFinite(e.y1) && e.text) {
      const txt = cleanMText(e.text);
      if (txt && txt.length <= 42) rawTexts.push({ x: e.x1, y: e.y1, text: txt, layer: e.layer });
    }
  }

  if (rawSegs.length === 0 && rawArcs.length === 0 && rawCircles.length === 0) {
    throw new Error('هیچ خط یا دیوار قابل خواندنی در فایل DXF پیدا نشد. مطمئن شوید فایل به صورت ASCII DXF ذخیره شده است.');
  }

  // Compute raw bounds for unit auto-detection & normalization
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const expand = (x, y) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const s of rawSegs) { expand(s.x1, s.y1); expand(s.x2, s.y2); }
  for (const a of rawArcs) { expand(a.x, a.y); }
  for (const c of rawCircles) { expand(c.x - c.r, c.y - c.r); expand(c.x + c.r, c.y + c.r); }

  const rawSpan = Math.max(maxX - minX, maxY - minY, 1);

  // Determine meter scale
  let scale = 1.0;
  let detectedUnit = 'متر (m)';
  if (unitMode === 'mm') { scale = 0.001; detectedUnit = 'میلی‌متر (mm)'; }
  else if (unitMode === 'cm') { scale = 0.01; detectedUnit = 'سانتی‌متر (cm)'; }
  else if (unitMode === 'm') { scale = 1.0; detectedUnit = 'متر (m)'; }
  else {
    const fromHeader = insunitsToScale(insunits);
    if (fromHeader && rawSpan * fromHeader.scale >= 1.5 && rawSpan * fromHeader.scale <= 400) {
      scale = fromHeader.scale;
      detectedUnit = fromHeader.label;
    } else if (rawSpan > 1500) {
      scale = 0.001;
      detectedUnit = 'میلی‌متر (تشخیص خودکار)';
    } else if (rawSpan > 150) {
      scale = 0.01;
      detectedUnit = 'سانتی‌متر (تشخیص خودکار)';
    } else {
      scale = 1.0;
      detectedUnit = 'متر (تشخیص خودکار)';
    }
  }

  // Convert CAD (+Y up) -> Home Studio (+Y down), normalized to (0, 0)
  const tx = x => +((x - minX) * scale).toFixed(2);
  const ty = y => +((maxY - y) * scale).toFixed(2);

  const roomW = Math.max(3, +((maxX - minX) * scale).toFixed(2));
  const roomH = Math.max(3, +((maxY - minY) * scale).toFixed(2));

  const walls = [];
  const items = [];
  const seenSeg = new Set();

  // Classify segments by layer
  const wallCandidates = [];
  let winIdx = 1, doorIdx = 1, colIdx = 1, lblIdx = 1;

  for (const s of rawSegs) {
    const x1 = tx(s.x1), y1 = ty(s.y1), x2 = tx(s.x2), y2 = ty(s.y2);
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.12) continue;

    // Deduplicate identical segments (either direction)
    const kA = `${Math.round(x1 * 20)},${Math.round(y1 * 20)}-${Math.round(x2 * 20)},${Math.round(y2 * 20)}`;
    const kB = `${Math.round(x2 * 20)},${Math.round(y2 * 20)}-${Math.round(x1 * 20)},${Math.round(y1 * 20)}`;
    if (seenSeg.has(kA) || seenSeg.has(kB)) continue;
    seenSeg.add(kA);

    const lyr = (s.layer || '').toUpperCase();
    if (/WIN|GLAZ|پنجره/.test(lyr) && len >= 0.4 && len <= 8) {
      const horiz = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
      items.push({
        id: `cad-win-${winIdx++}`,
        type: 'window',
        name: `پنجره ${winIdx - 1}`,
        x: +((x1 + x2) / 2).toFixed(2),
        y: +((y1 + y2) / 2).toFixed(2),
        w: horiz ? +len.toFixed(2) : 0.18,
        h: horiz ? 0.18 : +len.toFixed(2),
        angle: horiz ? 90 : 0,
        color: '#38bdf8',
        stroke: '#0284c7',
        visible: true,
        locked: false,
        z: 4
      });
    } else if (/TEXT|DIM|HATCH|GRID|AXIS|FURN|RUG|ZONE/.test(lyr)) {
      // Skip non-structural clutter layers from becoming 3D walls
      continue;
    } else {
      wallCandidates.push({ x1, y1, x2, y2, len });
    }
  }

  // Keep up to 450 longest structural segments so 3D stays 60fps smooth on mobile
  wallCandidates.sort((a, b) => b.len - a.len);
  const keptWalls = wallCandidates.slice(0, 450);
  keptWalls.forEach((w, idx) => {
    walls.push({
      id: `w-cad-${idx + 1}`,
      name: `دیوار ${idx + 1}`,
      x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2,
      thickness: 0.16,
      height: ceilingH,
      color: '#f3f1ec'
    });
  });

  // Detect Doors from ARCs (classic CAD door swing: 0.55m..1.35m radius, ~60..120° sweep)
  for (const a of rawArcs) {
    const r = a.r * scale;
    const sweep = ((a.a2 - a.a1) % 360 + 360) % 360;
    const isDoorLayer = /DOOR|DR|درب/.test((a.layer || '').toUpperCase());
    if ((isDoorLayer && r >= 0.45 && r <= 1.6) || (r >= 0.55 && r <= 1.35 && sweep >= 55 && sweep <= 125)) {
      const ang = Math.round(-a.a1);
      const rad = (ang * Math.PI) / 180;
      const cx = tx(a.x) + Math.cos(rad) * (r / 2);
      const cy = ty(a.y) + Math.sin(rad) * (r / 2);
      items.push({
        id: `cad-door-${doorIdx++}`,
        type: 'door',
        name: `درب ${doorIdx - 1}`,
        x: +cx.toFixed(2),
        y: +cy.toFixed(2),
        w: +r.toFixed(2),
        h: +r.toFixed(2),
        angle: ang,
        color: '#cbd5e1',
        stroke: '#64748b',
        visible: true,
        locked: false,
        z: 4
      });
    }
  }

  // Detect Columns / Plants / Tables from CIRCLEs
  for (const c of rawCircles.slice(0, 60)) {
    const d = +(c.r * 2 * scale).toFixed(2);
    if (d < 0.15 || d > 4.0) continue;
    const lyr = (c.layer || '').toUpperCase();
    const isCol = /COL|STR|ستون/.test(lyr);
    items.push({
      id: `cad-cir-${colIdx++}`,
      type: isCol ? 'column' : d >= 0.9 ? 'coffee' : 'plant',
      name: isCol ? `ستون ${colIdx - 1}` : d >= 0.9 ? 'میز گرد' : 'گلدان',
      x: tx(c.x),
      y: ty(c.y),
      w: d,
      h: d,
      angle: 0,
      color: isCol ? '#f3f1ec' : '#4d7c5b',
      stroke: '#64748b',
      visible: true,
      locked: false,
      z: 3
    });
  }

  // Import Room Labels (skip pure numbers like "2.50m" dimension strings)
  for (const t of rawTexts.slice(0, 40)) {
    if (/^[\d.,\s°mMcm]+$/.test(t.text)) continue;
    items.push({
      id: `cad-lbl-${lblIdx++}`,
      type: 'label',
      name: t.text,
      x: tx(t.x),
      y: ty(t.y),
      w: 1.6,
      h: 0.45,
      angle: 0,
      color: '#64748b',
      stroke: 'transparent',
      visible: true,
      locked: false,
      z: 5
    });
  }

  const baseName = String(filename || 'نقشه AutoCAD').replace(/\.dxf$/i, '').trim() || 'نقشه AutoCAD';
  const plan = {
    id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name: baseName,
    updatedAt: new Date().toISOString(),
    room: { w: roomW, h: roomH, ceilingH },
    snap: true,
    showDims: true,
    walls,
    items
  };

  return {
    plan,
    stats: {
      wallsCount: walls.length,
      doorsCount: doorIdx - 1,
      windowsCount: winIdx - 1,
      labelsCount: lblIdx - 1,
      detectedUnit,
      roomW,
      roomH
    }
  };
}
