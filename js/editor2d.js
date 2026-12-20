// Studio-grade 2D Architectural Floor Plan Editor
// Supports: Point-to-point wall drawing, wall endpoint resizing, furniture drag/resize/rotate,
// mobile pinch-zoom & 2-finger pan, ruler measurement, live cm clearances, and PNG export.

export class Editor2D {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks; // { getState, onSelect, onChange, onCommit, onZoomChange, onToast }

    this.zoom = 1.0;
    this.pan = { x: 0, y: 0 };
    this.baseScale = 40;

    this.selected = null; // { kind: 'item' | 'wall', id: string }
    this.tool = 'select'; // 'select' | 'wall' | 'measure'
    this.measurePts = null;
    this.draftWall = null;

    this.activePointers = new Map();
    this.gesture = null; // 'drag-item' | 'resize-item' | 'drag-wall-p1' | 'drag-wall-p2' | 'drag-wall' | 'draw-wall' | 'measure' | 'pan' | 'pinch'
    this.dragStartM = { x: 0, y: 0 };
    this.dragStartPx = { x: 0, y: 0 };
    this.panStart = { x: 0, y: 0 };
    this.origObj = null;
    this.pinchStart = null;

    this._bindEvents();
  }

  setTool(t) {
    this.tool = t;
    if (t !== 'measure') this.measurePts = null;
    if (t !== 'wall') this.draftWall = null;
    this.canvas.classList.toggle('drawing', t === 'wall' || t === 'measure');
    this.draw();
  }

  setSelected(sel) {
    this.selected = sel;
    this.draw();
  }

  setZoom(z) {
    this.zoom = Math.max(0.4, Math.min(3.0, +z.toFixed(2)));
    this.cb.onZoomChange?.(this.zoom);
    this.draw();
  }

  fitView() {
    this.zoom = 1.0;
    this.pan = { x: 0, y: 0 };
    this.cb.onZoomChange?.(this.zoom);
    this.draw();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(rect.width * dpr);
    this.canvas.height = Math.floor(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  computeLayout() {
    const st = this.cb.getState();
    const rect = this.canvas.parentElement.getBoundingClientRect();
    let minX = -3.6, maxX = st.room.w + 1.5, minY = -0.6, maxY = st.room.h + 0.8;
    for (const it of st.items) {
      if (it.visible === false) continue;
      minX = Math.min(minX, it.x - it.w / 2 - 0.5);
      maxX = Math.max(maxX, it.x + it.w / 2 + 0.5);
      minY = Math.min(minY, it.y - it.h / 2 - 0.5);
      maxY = Math.max(maxY, it.y + it.h / 2 + 0.5);
    }
    for (const wl of (st.walls || [])) {
      minX = Math.min(minX, wl.x1 - 0.5, wl.x2 - 0.5);
      maxX = Math.max(maxX, wl.x1 + 0.5, wl.x2 + 0.5);
      minY = Math.min(minY, wl.y1 - 0.5, wl.y2 - 0.5);
      maxY = Math.max(maxY, wl.y1 + 0.5, wl.y2 + 0.5);
    }
    const pad = 24;
    this.baseScale = Math.max(14, Math.min((rect.width - pad * 2) / (maxX - minX), (rect.height - pad * 2) / (maxY - minY)));
    const scale = this.baseScale * this.zoom;
    const originX = rect.width / 2 - ((minX + maxX) / 2) * scale + this.pan.x;
    const originY = rect.height / 2 - ((minY + maxY) / 2) * scale + this.pan.y;
    return { scale, originX, originY, vw: rect.width, vh: rect.height };
  }

  m2px(mx, my, lay) { return { x: lay.originX + mx * lay.scale, y: lay.originY + my * lay.scale }; }
  px2m(px, py, lay) { return { x: (px - lay.originX) / lay.scale, y: (py - lay.originY) / lay.scale }; }

  snap(v) {
    const st = this.cb.getState();
    return st.snap ? Math.round(v * 20) / 20 : Math.round(v * 100) / 100;
  }

  snapPointToAnchors(mx, my) {
    const st = this.cb.getState();
    const anchors = [
      { x: 0, y: 0 }, { x: st.room.w, y: 0 }, { x: 0, y: st.room.h }, { x: st.room.w, y: st.room.h }
    ];
    for (const wl of (st.walls || [])) {
      anchors.push({ x: wl.x1, y: wl.y1 }, { x: wl.x2, y: wl.y2 });
    }
    for (const a of anchors) {
      if (Math.hypot(mx - a.x, my - a.y) < 0.22) return { x: a.x, y: a.y };
    }
    return { x: this.snap(mx), y: this.snap(my) };
  }

  // === DRAWING ===
  draw(exportWhite = false) {
    const st = this.cb.getState();
    const ctx = this.ctx;
    const lay = this.computeLayout();
    const s = lay.scale;
    const isDark = !exportWhite && document.body.classList.contains('dark');

    ctx.clearRect(0, 0, lay.vw, lay.vh);
    if (exportWhite) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, lay.vw, lay.vh);
    }

    const rx = lay.originX, ry = lay.originY;
    const rw = st.room.w * s, rh = st.room.h * s;

    // 1. Background zones
    for (const z of st.items.filter(i => i.visible !== false && (i.z || 0) < 0)) {
      const p = this.m2px(z.x, z.y, lay);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((z.angle || 0) * Math.PI / 180);
      this._drawItem(z, s, this.selected?.kind === 'item' && this.selected.id === z.id && !exportWhite, exportWhite);
      ctx.restore();
    }

    // 2. Main Hall Marble Floor (no hardcoded fixed walls — ALL walls are editable in st.walls!)
    this._drawMarbleFloor(rx, ry, rw, rh, s, isDark);

    // 3. ALL Walls (perimeter + interior + custom drawn — every single one is clickable & resizable!)
    for (const wl of (st.walls || [])) {
      const isSel = this.selected?.kind === 'wall' && this.selected.id === wl.id && !exportWhite;
      this._drawWallSegment(wl, lay, isSel, isDark);
    }
    if (this.draftWall) {
      this._drawWallSegment(this.draftWall, lay, true, isDark, true);
    }

    // 4. All Furniture, Rugs, Doors, Windows
    const rest = st.items.filter(i => i.visible !== false && (i.z || 0) >= 0).sort((a, b) => (a.z || 1) - (b.z || 1));
    for (const it of rest) {
      const p = this.m2px(it.x, it.y, lay);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((it.angle || 0) * Math.PI / 180);
      this._drawItem(it, s, this.selected?.kind === 'item' && this.selected.id === it.id && !exportWhite, exportWhite);
      ctx.restore();
    }

    // 5. Live Clearance Lines for Selected Item
    if (st.showDims && this.selected?.kind === 'item' && !exportWhite) {
      const sel = st.items.find(i => i.id === this.selected.id);
      if (sel && sel.visible !== false && !sel.type.startsWith('zone-')) {
        this._drawClearances(sel, lay, rx, ry, rw, rh);
      }
    }

    // 6. Ruler Overlay
    if (this.measurePts) {
      this._drawRuler(this.measurePts, lay);
    }
  }

  _drawMarbleFloor(x, y, w, h, s, isDark) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = isDark ? '#232830' : '#eceef1';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(100,116,139,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = s; gx < w; gx += s) { ctx.moveTo(x + gx, y); ctx.lineTo(x + gx, y + h); }
    for (let gy = s; gy < h; gy += s) { ctx.moveTo(x, y + gy); ctx.lineTo(x + w, y + gy); }
    ctx.stroke();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const sy = y + (h / 6) * i + 12;
      ctx.moveTo(x + 4, sy);
      ctx.bezierCurveTo(x + w * 0.35, sy + 18, x + w * 0.65, sy - 14, x + w - 4, sy + 10);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawWallSegment(wl, lay, isSel, isDark, isDraft = false) {
    const ctx = this.ctx;
    const p1 = this.m2px(wl.x1, wl.y1, lay);
    const p2 = this.m2px(wl.x2, wl.y2, lay);
    const lenM = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
    ctx.save();
    ctx.lineCap = 'square';
    ctx.strokeStyle = isSel ? '#c85a32' : (isDark ? '#cbd5e1' : '#252a30');
    ctx.lineWidth = Math.max(4, (wl.thickness || 0.16) * lay.scale);
    if (isDraft) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isSel || isDraft) {
      // Big touch-friendly draggable endpoint handles P1 & P2
      for (const pt of [p1, p2]) {
        ctx.fillStyle = 'rgba(200, 90, 50, 0.22)';
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#c85a32';
        ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      // Length badge
      const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
      const txt = `${lenM.toFixed(2)}m`;
      ctx.font = 'bold 11.5px Tahoma, sans-serif';
      const tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = '#c85a32';
      ctx.beginPath(); ctx.roundRect(midX - tw / 2, midY - 24, tw, 20, 999); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, midX, midY - 14);
    } else if (lenM >= 1.2) {
      // Subtle always-visible wall length indicator so user sees every wall's dimension!
      const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
      ctx.fillStyle = isDark ? 'rgba(203,213,225,0.65)' : 'rgba(71,85,105,0.75)';
      ctx.font = 'bold 9.5px Tahoma, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const isVert = Math.abs(p2.y - p1.y) > Math.abs(p2.x - p1.x);
      ctx.fillText(`${lenM.toFixed(1)}m`, isVert ? midX + 18 : midX, isVert ? midY : midY - 10);
    }
    ctx.restore();
  }

  _drawRug(it, w, h, s) {
    const ctx = this.ctx;
    const styles = {
      'vintage-sage':  { bg: '#ebe4d4', border: '#6b8270', motif: '#5f7a68', accent: '#c86a46' },
      'sultan-terra':  { bg: '#f0e7d6', border: '#b85d38', motif: '#c85a32', accent: '#547369' },
      'ivory-minimal': { bg: '#f4f0e6', border: '#c5baa7', motif: '#b8ad9b', accent: '#d2c8b8' },
      'sage-modern':   { bg: '#d6dfd7', border: '#6c8571', motif: '#56705c', accent: '#c8734d' },
      'warm-greige':   { bg: '#dfd9cf', border: '#8f8476', motif: '#7d7366', accent: '#b86c4b' }
    };
    const st = styles[it.rugStyle] || styles['vintage-sage'];

    ctx.shadowColor = 'rgba(0,0,0,0.12)';
    ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillStyle = st.bg;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';

    // Fringes
    ctx.strokeStyle = 'rgba(180,170,152,0.75)';
    ctx.lineWidth = 1;
    const step = Math.max(4, s * 0.1);
    ctx.beginPath();
    for (let fx = -w / 2 + 2; fx < w / 2 - 2; fx += step) {
      ctx.moveTo(fx, -h / 2); ctx.lineTo(fx, -h / 2 - 3);
      ctx.moveTo(fx, h / 2);  ctx.lineTo(fx, h / 2 + 3);
    }
    ctx.stroke();

    const b1 = Math.min(10, Math.min(w, h) * 0.08);
    const b2 = b1 + Math.min(5, Math.min(w, h) * 0.04);
    ctx.strokeStyle = st.border;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-w / 2 + b1, -h / 2 + b1, w - b1 * 2, h - b1 * 2);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-w / 2 + b2, -h / 2 + b2, w - b2 * 2, h - b2 * 2);

    ctx.globalAlpha = 0.34;
    const cols = Math.max(2, Math.round(w / (s * 0.75)));
    const rows = Math.max(2, Math.round(h / (s * 0.85)));
    const cellW = (w - b2 * 2.6) / cols, cellH = (h - b2 * 2.6) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const mx = -w / 2 + b2 * 1.3 + cellW * (c + 0.5);
        const my = -h / 2 + b2 * 1.3 + cellH * (r + 0.5);
        ctx.fillStyle = (r + c) % 2 === 0 ? st.motif : st.accent;
        ctx.beginPath();
        ctx.moveTo(mx, my - cellH * 0.24);
        ctx.lineTo(mx + cellW * 0.14, my);
        ctx.lineTo(mx, my + cellH * 0.24);
        ctx.lineTo(mx - cellW * 0.14, my);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  _drawItem(it, s, isSel, exportWhite) {
    const ctx = this.ctx;
    const w = it.w * s, h = it.h * s;
    const primaryCol = '#c85a32';
    const isDark = !exportWhite && document.body.classList.contains('dark');

    ctx.save();

    if (it.type.startsWith('zone-')) {
      ctx.fillStyle = isDark ? (it.type === 'zone-kitchen' ? '#27231e' : '#1d2228') : it.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      if (it.type === 'zone-terrace') {
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        ctx.lineWidth = 1;
        for (let ty = -h / 2; ty < h / 2; ty += s * 0.45) {
          ctx.beginPath(); ctx.moveTo(-w / 2, ty); ctx.lineTo(w / 2, ty); ctx.stroke();
        }
      }
      ctx.strokeStyle = isSel ? primaryCol : (isDark ? '#4a5568' : it.stroke);
      ctx.lineWidth = isSel ? 2.5 : 1.4;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = isDark ? '#98a2b0' : '#64748b';
      ctx.font = `bold ${Math.max(10, Math.min(13, s * 0.28))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(it.name, 0, 0);
      ctx.restore();
      return;
    }

    if (it.type === 'rug') {
      this._drawRug(it, w, h, s);
      if (isSel) { ctx.strokeStyle = primaryCol; ctx.lineWidth = 2.4; ctx.strokeRect(-w / 2, -h / 2, w, h); }
      ctx.fillStyle = '#4a4235';
      ctx.font = `bold ${Math.max(8.5, Math.min(11, s * 0.22))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`${it.name} (${it.w.toFixed(1)}×${it.h.toFixed(1)}m)`, 0, -h / 2 + 12);
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (!['window', 'window-terrace', 'door', 'glass-door', 'label'].includes(it.type)) {
      ctx.shadowColor = 'rgba(0,0,0,0.16)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 2;
    }

    if (it.type === 'sofa' || it.type === 'sofa-console') {
      const horiz = w >= h;
      const bw = horiz ? w : h, bh = horiz ? h : w;
      ctx.save();
      if (!horiz) ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = it.color;
      ctx.strokeStyle = isSel ? primaryCol : '#8c8070';
      ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 8); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      ctx.beginPath(); ctx.roundRect(-bw / 2 + 3, -bh / 2 + 3, bw - 6, bh * 0.28, 5); ctx.fill();
      const armW = Math.min(bw * 0.11, 0.22 * s);
      ctx.fillStyle = 'rgba(0,0,0,0.045)';
      ctx.beginPath(); ctx.roundRect(-bw / 2 + 2, -bh / 2 + 2, armW, bh - 4, 5); ctx.fill();
      ctx.beginPath(); ctx.roundRect(bw / 2 - armW - 2, -bh / 2 + 2, armW, bh - 4, 5); ctx.fill();

      if (it.type === 'sofa-console') {
        const cw = Math.min(bw * 0.24, 0.65 * s);
        ctx.fillStyle = '#9c6840'; ctx.strokeStyle = '#6b4223'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(-cw / 2, -bh / 2 + 3, cw, bh - 6, 3); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e5e0d5'; ctx.fillRect(-cw * 0.28, -bh * 0.14, cw * 0.56, bh * 0.28);
        ctx.fillStyle = '#c9a24b'; ctx.beginPath(); ctx.arc(0, 0, Math.min(cw, bh) * 0.14, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(130,118,102,0.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, -bh / 2 + bh * 0.3); ctx.lineTo(0, bh / 2 - 3); ctx.stroke();
      }
      ctx.fillStyle = '#c85a32';
      const pw = Math.min(bw * 0.14, 0.32 * s), ph = Math.min(bh * 0.22, 0.18 * s);
      ctx.save(); ctx.translate(-bw / 2 + armW + pw * 0.7, -bh / 2 + bh * 0.34); ctx.rotate(0.25);
      ctx.beginPath(); ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 3); ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(bw / 2 - armW - pw * 0.7, -bh / 2 + bh * 0.34); ctx.rotate(-0.25);
      ctx.beginPath(); ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 3); ctx.fill(); ctx.restore();
      ctx.restore();
    } else if (it.type === 'armchair') {
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#7a351b'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 8); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#8b562e';
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2 + 2, Math.max(4, w * 0.13), h - 4, 3); ctx.fill();
      ctx.beginPath(); ctx.roundRect(w / 2 - Math.max(4, w * 0.13), -h / 2 + 2, Math.max(4, w * 0.13), h - 4, 3); ctx.fill();
      ctx.fillStyle = '#f5f1e8'; ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.roundRect(-w * 0.27, -h * 0.34, w * 0.54, h * 0.26, 4); ctx.fill(); ctx.stroke();
    } else if (it.type === 'coffee') {
      const r1 = Math.min(w, h) * 0.45;
      ctx.fillStyle = '#c85a32'; ctx.strokeStyle = isSel ? primaryCol : '#7a351b'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.beginPath(); ctx.arc(-w * 0.17, h * 0.06, r1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#a66d42'; ctx.beginPath(); ctx.arc(-w * 0.17, h * 0.06, r1 * 0.82, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9c643b'; ctx.strokeStyle = isSel ? primaryCol : '#633c1f'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(w * 0.18, -h * 0.05, r1 * 0.92, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#b47b4e'; ctx.beginPath(); ctx.arc(w * 0.18, -h * 0.05, r1 * 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a3426'; ctx.beginPath(); ctx.arc(w * 0.20, -h * 0.07, r1 * 0.2, 0, Math.PI * 2); ctx.fill();
    } else if (it.type === 'dining') {
      const horiz = w >= h;
      const bw = horiz ? w : h, bh = horiz ? h : w;
      ctx.save();
      if (!horiz) ctx.rotate(-Math.PI / 2);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#e5ddd0'; ctx.strokeStyle = '#9c9282'; ctx.lineWidth = 1;
      const chW = Math.min(bw * 0.2, 0.42 * s), chD = Math.min(bh * 0.34, 0.36 * s);
      for (const cx of [-bw * 0.30, 0, bw * 0.30]) {
        ctx.beginPath(); ctx.roundRect(cx - chW / 2, -bh / 2 - chD * 0.65, chW, chD, 4); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(cx - chW / 2, bh / 2 - chD * 0.35, chW, chD, 4); ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.roundRect(-bw / 2 - chD * 0.65, -chW / 2, chD, chW, 4); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(bw / 2 - chD * 0.35, -chW / 2, chD, chW, 4); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 7;
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#5c381c'; ctx.lineWidth = isSel ? 2.4 : 1.5;
      ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 5); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8.5, Math.min(11, s * 0.22))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
      ctx.restore();
    } else if (it.type === 'island') {
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#6e4524'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(w * 0.16, -h / 2 + 4); ctx.lineTo(w * 0.16, h / 2 - 4); ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      if (h > w * 1.4) ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8.5, Math.min(11, s * 0.22))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
      ctx.restore();
    } else if (it.type === 'tv') {
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#4f321c'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#14171a'; ctx.fillRect(-w * 0.36, h * 0.15, w * 0.72, Math.max(4, h * 0.22));
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8, Math.min(10.5, s * 0.2))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TV', 0, -h * 0.12);
    } else if (it.type === 'stool') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#7a351b'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#6b3e20'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.85, -Math.PI * 0.4, Math.PI * 0.4); ctx.stroke();
    } else if (it.type === 'plant') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = '#e5dfd5'; ctx.strokeStyle = isSel ? primaryCol : '#8c8376'; ctx.lineWidth = isSel ? 2.2 : 1.2;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      for (let a = 0; a < 7; a++) {
        ctx.save(); ctx.rotate((a * Math.PI * 2) / 7);
        ctx.fillStyle = a % 2 === 0 ? '#4d7c5b' : '#3a6347';
        ctx.beginPath(); ctx.ellipse(r * 0.48, 0, r * 0.46, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (it.type === 'lamp') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = 'rgba(250, 215, 130, 0.35)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f5eedc'; ctx.strokeStyle = isSel ? primaryCol : '#b39a68'; ctx.lineWidth = isSel ? 2.2 : 1.4;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (it.type === 'bed') {
      ctx.fillStyle = '#f1ede4'; ctx.strokeStyle = isSel ? primaryCol : '#8c8070'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 5); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(-w * 0.42, -h * 0.42, w * 0.38, h * 0.2, 4); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(w * 0.04, -h * 0.42, w * 0.38, h * 0.2, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d4653f'; ctx.globalAlpha = 0.22;
      ctx.fillRect(-w / 2 + 2, -h * 0.08, w - 4, h * 0.56); ctx.globalAlpha = 1;
    } else if (it.type === 'window' || it.type === 'window-terrace') {
      ctx.fillStyle = it.type === 'window-terrace' ? '#0ea5e9' : '#38bdf8';
      ctx.strokeStyle = isSel ? primaryCol : '#0369a1'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (h >= w) { ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2); } else { ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); }
      ctx.stroke();
    } else if (it.type === 'door') {
      const leaf = Math.max(w, h);
      ctx.strokeStyle = isSel ? primaryCol : '#8b5a2b'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-leaf / 2, 0); ctx.lineTo(-leaf / 2, -leaf); ctx.stroke();
      ctx.strokeStyle = isSel ? primaryCol : 'rgba(139, 90, 43, 0.5)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(-leaf / 2, 0, leaf, -Math.PI / 2, 0); ctx.stroke(); ctx.setLineDash([]);
    } else if (it.type === 'glass-door') {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.78)'; ctx.strokeStyle = isSel ? primaryCol : '#0f172a'; ctx.lineWidth = isSel ? 2.4 : 1.5;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (it.type === 'column') {
      ctx.fillStyle = isDark ? '#cbd5e1' : '#2c3238'; ctx.strokeStyle = isSel ? primaryCol : '#111827'; ctx.lineWidth = isSel ? 2.5 : 1;
      ctx.fillRect(-w / 2, -h / 2, w, h); if (isSel) ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (it.type === 'radiator') {
      ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = isSel ? primaryCol : '#94a3b8'; ctx.lineWidth = isSel ? 2.2 : 1.2;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (it.type === 'label') {
      ctx.fillStyle = isSel ? 'rgba(200,90,50,0.12)' : 'rgba(100,116,139,0.08)';
      ctx.strokeStyle = isSel ? primaryCol : 'transparent'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = isDark ? '#eef1f5' : '#1f2428';
      ctx.font = `bold ${Math.max(10, Math.min(13, s * 0.28))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
    } else {
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : (it.stroke || '#64748b'); ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.save();
      if (h > w * 1.6 && w < 42) ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#334155'; ctx.font = `bold ${Math.max(8, Math.min(11, s * 0.22))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
      ctx.restore();
    }

    if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
    ctx.restore();
  }

  _drawResizeHandle(w, h) {
    const ctx = this.ctx;
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#c85a32'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  _drawClearances(sel, lay, rx, ry, rw, rh) {
    const ctx = this.ctx, st = this.cb.getState(), s = lay.scale;
    const effW = Math.abs(sel.angle % 180) === 90 ? sel.h : sel.w;
    const effH = Math.abs(sel.angle % 180) === 90 ? sel.w : sel.h;
    const leftGap = sel.x - effW / 2;
    const rightGap = st.room.w - (sel.x + effW / 2);
    const botGap = st.room.h - (sel.y + effH / 2);

    ctx.save();
    ctx.strokeStyle = '#c85a32'; ctx.fillStyle = '#c85a32'; ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]); ctx.font = 'bold 10.5px Tahoma, sans-serif'; ctx.textAlign = 'center';
    const cx = lay.originX + sel.x * s, cy = lay.originY + sel.y * s;

    if (leftGap > 0.12 && leftGap < st.room.w) {
      const x2 = lay.originX + (sel.x - effW / 2) * s;
      ctx.beginPath(); ctx.moveTo(rx, cy); ctx.lineTo(x2, cy); ctx.stroke();
      ctx.fillText(`${Math.round(leftGap * 100)}cm`, (rx + x2) / 2, cy - 5);
    }
    if (rightGap > 0.12 && rightGap < st.room.w) {
      const x1 = lay.originX + (sel.x + effW / 2) * s;
      ctx.beginPath(); ctx.moveTo(x1, cy); ctx.lineTo(rx + rw, cy); ctx.stroke();
      ctx.fillText(`${Math.round(rightGap * 100)}cm`, (x1 + rx + rw) / 2, cy - 5);
    }
    if (botGap > 0.12 && botGap < 5.5) {
      const y1 = lay.originY + (sel.y + effH / 2) * s;
      ctx.beginPath(); ctx.moveTo(cx, y1); ctx.lineTo(cx, ry + rh); ctx.stroke();
      ctx.fillText(`${Math.round(botGap * 100)}cm`, cx + 20, (y1 + ry + rh) / 2);
    }
    ctx.restore();
  }

  _drawRuler(pts, lay) {
    const ctx = this.ctx;
    const p1 = this.m2px(pts.x1, pts.y1, lay), p2 = this.m2px(pts.x2, pts.y2, lay);
    const dist = Math.hypot(pts.x2 - pts.x1, pts.y2 - pts.y1);
    ctx.save();
    ctx.strokeStyle = '#3d6b59'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    ctx.fillStyle = '#3d6b59';
    ctx.beginPath(); ctx.arc(p1.x, p1.y, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p2.x, p2.y, 4.5, 0, Math.PI * 2); ctx.fill();
    const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
    const txt = `${dist.toFixed(2)}m (${Math.round(dist * 100)}cm)`;
    ctx.font = 'bold 11.5px Tahoma, sans-serif';
    const tw = ctx.measureText(txt).width + 14;
    ctx.fillStyle = '#3d6b59'; ctx.beginPath(); ctx.roundRect(midX - tw / 2, midY - 22, tw, 20, 999); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, midX, midY - 12);
    ctx.restore();
  }

  // === HIT TESTS ===
  _hitWallEndpoint(px, py, lay) {
    if (this.selected?.kind !== 'wall') return null;
    const wl = (this.cb.getState().walls || []).find(w => w.id === this.selected.id);
    if (!wl) return null;
    const p1 = this.m2px(wl.x1, wl.y1, lay), p2 = this.m2px(wl.x2, wl.y2, lay);
    if (Math.hypot(px - p1.x, py - p1.y) <= 26) return { wall: wl, end: 'p1' };
    if (Math.hypot(px - p2.x, py - p2.y) <= 26) return { wall: wl, end: 'p2' };
    return null;
  }

  _hitWallSegment(mx, my) {
    const walls = this.cb.getState().walls || [];
    for (let i = walls.length - 1; i >= 0; i--) {
      const w = walls[i];
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const lenSq = dx * dx + dy * dy || 0.0001;
      const t = Math.max(0, Math.min(1, ((mx - w.x1) * dx + (my - w.y1) * dy) / lenSq));
      const px = w.x1 + t * dx, py = w.y1 + t * dy;
      if (Math.hypot(mx - px, my - py) <= Math.max(0.28, (w.thickness || 0.16) / 2 + 0.18)) return w;
    }
    return null;
  }

  _hitItemResize(px, py, lay) {
    if (this.selected?.kind !== 'item') return false;
    const sel = this.cb.getState().items.find(i => i.id === this.selected.id);
    if (!sel || sel.locked || sel.visible === false) return false;
    const p = this.m2px(sel.x, sel.y, lay);
    const rad = (sel.angle || 0) * Math.PI / 180;
    const hw = (sel.w * lay.scale) / 2, hh = (sel.h * lay.scale) / 2;
    const hx = p.x + hw * Math.cos(rad) - hh * Math.sin(rad);
    const hy = p.y + hw * Math.sin(rad) + hh * Math.cos(rad);
    return Math.hypot(px - hx, py - hy) <= 18;
  }

  _hitItem(mx, my) {
    const sorted = [...this.cb.getState().items].filter(i => i.visible !== false).sort((a, b) => (b.z || 1) - (a.z || 1));
    for (const it of sorted) {
      const dx = mx - it.x, dy = my - it.y;
      const rad = -(it.angle || 0) * Math.PI / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(lx) <= it.w / 2 + 0.14 && Math.abs(ly) <= it.h / 2 + 0.14) return it;
    }
    return null;
  }

  _getPx(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      const p = this._getPx(e);
      this.activePointers.set(e.pointerId, p);

      if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        this.gesture = 'pinch';
        this.pinchStart = {
          dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
          midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2,
          zoom: this.zoom, pan: { ...this.pan }
        };
        return;
      }

      const lay = this.computeLayout();
      const m = this.px2m(p.x, p.y, lay);

      if (this.tool === 'measure') {
        this.gesture = 'measure';
        this.measurePts = { x1: this.snap(m.x), y1: this.snap(m.y), x2: this.snap(m.x), y2: this.snap(m.y) };
        this.draw();
        return;
      }

      if (this.tool === 'wall') {
        const sp = this.snapPointToAnchors(m.x, m.y);
        this.gesture = 'draw-wall';
        this.draftWall = { id: 'wall-' + Date.now(), x1: sp.x, y1: sp.y, x2: sp.x, y2: sp.y, thickness: 0.16, height: this.cb.getState().room.ceilingH || 2.95, color: '#f3f1ec' };
        this.draw();
        return;
      }

      // Check selected wall endpoint handle first
      const we = this._hitWallEndpoint(p.x, p.y, lay);
      if (we) {
        this.gesture = we.end === 'p1' ? 'drag-wall-p1' : 'drag-wall-p2';
        this.origObj = { ...we.wall };
        c.classList.add('dragging');
        return;
      }

      // Check selected item resize handle
      if (this._hitItemResize(p.x, p.y, lay)) {
        const sel = this.cb.getState().items.find(i => i.id === this.selected.id);
        this.gesture = 'resize-item';
        this.origObj = { ...sel };
        c.classList.add('dragging');
        return;
      }

      // Hit wall segment
      const hw = this._hitWallSegment(m.x, m.y);
      if (hw) {
        this.selected = { kind: 'wall', id: hw.id };
        this.gesture = 'drag-wall';
        this.dragStartM = m;
        this.origObj = { ...hw };
        c.classList.add('dragging');
        this.cb.onSelect?.(this.selected);
        this.draw();
        return;
      }

      // Hit item
      const hi = this._hitItem(m.x, m.y);
      if (hi) {
        this.selected = { kind: 'item', id: hi.id };
        if (!hi.locked) {
          this.gesture = 'drag-item';
          this.dragStartM = m;
          this.origObj = { ...hi };
          c.classList.add('dragging');
        } else {
          this.gesture = 'pan';
          this.dragStartPx = p; this.panStart = { ...this.pan };
        }
        this.cb.onSelect?.(this.selected);
        this.draw();
        return;
      }

      // Empty background -> Pan
      this.gesture = 'pan';
      this.dragStartPx = p;
      this.panStart = { ...this.pan };
      c.classList.add('dragging');
    });

    c.addEventListener('pointermove', e => {
      if (!this.activePointers.has(e.pointerId)) return;
      const p = this._getPx(e);
      this.activePointers.set(e.pointerId, p);

      if (this.gesture === 'pinch' && this.activePointers.size === 2 && this.pinchStart) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
        this.zoom = Math.max(0.4, Math.min(3.0, +(this.pinchStart.zoom * (dist / Math.max(10, this.pinchStart.dist))).toFixed(2)));
        this.pan.x = this.pinchStart.pan.x + (midX - this.pinchStart.midX);
        this.pan.y = this.pinchStart.pan.y + (midY - this.pinchStart.midY);
        this.cb.onZoomChange?.(this.zoom);
        this.draw();
        return;
      }

      const lay = this.computeLayout();
      const m = this.px2m(p.x, p.y, lay);
      const st = this.cb.getState();

      if (this.gesture === 'measure' && this.measurePts) {
        this.measurePts.x2 = this.snap(m.x); this.measurePts.y2 = this.snap(m.y);
        this.draw();
      } else if (this.gesture === 'draw-wall' && this.draftWall) {
        const sp = this.snapPointToAnchors(m.x, m.y);
        // Orthogonal assist when close to horizontal/vertical
        if (Math.abs(sp.x - this.draftWall.x1) < 0.18) sp.x = this.draftWall.x1;
        if (Math.abs(sp.y - this.draftWall.y1) < 0.18) sp.y = this.draftWall.y1;
        this.draftWall.x2 = sp.x; this.draftWall.y2 = sp.y;
        this.draw();
      } else if (this.gesture === 'drag-wall-p1' || this.gesture === 'drag-wall-p2') {
        const wl = (st.walls || []).find(w => w.id === this.selected?.id);
        if (!wl) return;
        const sp = this.snapPointToAnchors(m.x, m.y);
        // Orthogonal assist so stretching walls stays perfectly straight!
        const ox = this.gesture === 'drag-wall-p1' ? wl.x2 : wl.x1;
        const oy = this.gesture === 'drag-wall-p1' ? wl.y2 : wl.y1;
        if (Math.abs(sp.x - ox) < 0.18) sp.x = ox;
        if (Math.abs(sp.y - oy) < 0.18) sp.y = oy;
        if (this.gesture === 'drag-wall-p1') { wl.x1 = sp.x; wl.y1 = sp.y; }
        else { wl.x2 = sp.x; wl.y2 = sp.y; }
        this.cb.onChange?.(); this.draw();
      } else if (this.gesture === 'drag-wall' && this.origObj) {
        const wl = (st.walls || []).find(w => w.id === this.selected?.id);
        if (!wl) return;
        const dx = this.snap(m.x - this.dragStartM.x), dy = this.snap(m.y - this.dragStartM.y);
        wl.x1 = +(this.origObj.x1 + dx).toFixed(2); wl.y1 = +(this.origObj.y1 + dy).toFixed(2);
        wl.x2 = +(this.origObj.x2 + dx).toFixed(2); wl.y2 = +(this.origObj.y2 + dy).toFixed(2);
        this.cb.onChange?.(); this.draw();
      } else if (this.gesture === 'drag-item' && this.origObj) {
        const sel = st.items.find(i => i.id === this.selected?.id);
        if (!sel) return;
        sel.x = this.snap(this.origObj.x + (m.x - this.dragStartM.x));
        sel.y = this.snap(this.origObj.y + (m.y - this.dragStartM.y));
        this.cb.onChange?.(); this.draw();
      } else if (this.gesture === 'resize-item' && this.origObj) {
        const sel = st.items.find(i => i.id === this.selected?.id);
        if (!sel) return;
        const dx = m.x - sel.x, dy = m.y - sel.y;
        const rad = -(sel.angle || 0) * Math.PI / 180;
        const lx = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad));
        const ly = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad));
        sel.w = Math.max(0.2, this.snap(lx * 2));
        sel.h = Math.max(0.2, this.snap(ly * 2));
        this.cb.onChange?.(); this.draw();
      } else if (this.gesture === 'pan') {
        this.pan.x = this.panStart.x + (p.x - this.dragStartPx.x);
        this.pan.y = this.panStart.y + (p.y - this.dragStartPx.y);
        this.draw();
      }
    });

    const endPtr = e => {
      this.activePointers.delete(e.pointerId);
      if (this.gesture === 'draw-wall' && this.draftWall) {
        const len = Math.hypot(this.draftWall.x2 - this.draftWall.x1, this.draftWall.y2 - this.draftWall.y1);
        if (len >= 0.25) {
          const st = this.cb.getState();
          st.walls = st.walls || [];
          st.walls.push(this.draftWall);
          this.selected = { kind: 'wall', id: this.draftWall.id };
          this.cb.onSelect?.(this.selected);
          this.cb.onCommit?.();
          this.cb.onToast?.(`دیوار ${len.toFixed(2)} متری رسم شد 🧱`);
        }
        this.draftWall = null;
        this.draw();
      } else if (['drag-item', 'resize-item', 'drag-wall', 'drag-wall-p1', 'drag-wall-p2'].includes(this.gesture)) {
        this.cb.onCommit?.();
      }
      if (this.activePointers.size === 0) {
        this.gesture = null;
        this.pinchStart = null;
        c.classList.remove('dragging');
      }
    };
    c.addEventListener('pointerup', endPtr);
    c.addEventListener('pointercancel', endPtr);

    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.setZoom(this.zoom + (e.deltaY < 0 ? 0.1 : -0.1));
    }, { passive: false });
  }

  captureDataURL() {
    this.draw(true);
    const url = this.canvas.toDataURL('image/png');
    this.draw(false);
    return url;
  }
}
