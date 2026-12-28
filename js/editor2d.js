// Studio-Grade 2D Architectural Floor Plan Renderer & Interactive Editor
// Features: Daylight shafts from windows, veined marble slabs, detailed kitchen (stove, sink, fridge),
// architectural beveled walls with editable endpoints, woven furniture & vintage cypress rug motifs,
// pinch-zoom, 2-finger pan, ruler tool, and crisp PNG export.

export class Editor2D {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;

    this.zoom = 1.0;
    this.pan = { x: 0, y: 0 };
    this.baseScale = 40;

    this.selected = null; // { kind: 'item' | 'wall', id: string }
    this.tool = 'select'; // 'select' | 'wall' | 'measure'
    this.measurePts = null;
    this.draftWall = null;
    // Coohom-style Interactive 2D Camera Pin & FOV Cone (drag to place & aim 3D interior view!)
    this.cameraPin = { x: 2.5, y: 3.0, angle: Math.PI / 2 };
    this._lastCamTap = 0;

    this.activePointers = new Map();
    this.gesture = null;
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

  setSelected(sel) { this.selected = sel; this.draw(); }

  setCameraPin(pose) {
    if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.y)) return;
    this.cameraPin = { x: pose.x, y: pose.y, angle: Number.isFinite(pose.angle) ? pose.angle : this.cameraPin.angle };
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
    const isMobile = window.innerWidth <= 880;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    this.canvas.width = Math.floor(rect.width * dpr);
    this.canvas.height = Math.floor(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  scheduleDraw() {
    if (this._rafDraw) return;
    this._rafDraw = requestAnimationFrame(() => {
      this._rafDraw = null;
      this.draw();
    });
  }

  computeLayout() {
    const st = this.cb.getState();
    const rect = this.canvas.parentElement.getBoundingClientRect();
    let minX = -3.8, maxX = st.room.w + 1.6, minY = -0.8, maxY = st.room.h + 0.9;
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
    const pad = 28;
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
    for (const wl of (st.walls || [])) anchors.push({ x: wl.x1, y: wl.y1 }, { x: wl.x2, y: wl.y2 });
    for (const a of anchors) {
      if (Math.hypot(mx - a.x, my - a.y) < 0.22) return { x: a.x, y: a.y };
    }
    return { x: this.snap(mx), y: this.snap(my) };
  }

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
    } else {
      // Fast cached architectural square-grid pattern (1 single fillRect -> 60fps on mobile!)
      ctx.fillStyle = isDark ? '#191919' : '#f4f4f1';
      ctx.fillRect(0, 0, lay.vw, lay.vh);
      const patKey = isDark ? 'dark-grid' : 'light-grid';
      if (!this._dotPat || this._dotPatKey !== patKey) {
        const pc = document.createElement('canvas'); pc.width = 28; pc.height = 28;
        const pg = pc.getContext('2d');
        pg.strokeStyle = isDark ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.032)';
        pg.lineWidth = 1;
        pg.beginPath(); pg.moveTo(0.5, 0); pg.lineTo(0.5, 28); pg.moveTo(0, 0.5); pg.lineTo(28, 0.5); pg.stroke();
        pg.fillStyle = isDark ? 'rgba(255,255,255,0.085)' : 'rgba(0,0,0,0.065)';
        pg.fillRect(0, 0, 1.5, 1.5);
        this._dotPat = ctx.createPattern(pc, 'repeat');
        this._dotPatKey = patKey;
      }
      ctx.fillStyle = this._dotPat;
      ctx.fillRect(0, 0, lay.vw, lay.vh);
    }

    const rx = lay.originX, ry = lay.originY;
    const rw = st.room.w * s, rh = st.room.h * s;

    // 1. Background zones (kitchen, terrace, hallway, dirty kitchen)
    for (const z of st.items.filter(i => i.visible !== false && (i.z || 0) < 0)) {
      const p = this.m2px(z.x, z.y, lay);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((z.angle || 0) * Math.PI / 180);
      this._drawItem(z, s, this.selected?.kind === 'item' && this.selected.id === z.id && !exportWhite, exportWhite);
      ctx.restore();
    }

    // 2. Main Ground: Satellite Aerial Photo (for Garden/Land) OR Veined Marble Porcelain Floor
    if (st.groundImage) {
      if (!this._groundImg || this._groundImgSrc !== st.groundImage) {
        this._groundImgSrc = st.groundImage;
        this._groundImg = new Image();
        this._groundImg.onload = () => this.draw();
        this._groundImg.src = st.groundImage;
      }
      if (this._groundImg.complete && this._groundImg.naturalWidth > 0) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this._groundImg, rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#4f6d47';
        ctx.fillRect(rx, ry, rw, rh);
      }
    } else if (st.spaceType === 'garden') {
      ctx.fillStyle = isDark ? '#1e3222' : '#d5e4c8';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,60,30,0.12)';
      ctx.lineWidth = 1;
      for (let gx = rx; gx <= rx + rw; gx += s * 2) { ctx.beginPath(); ctx.moveTo(gx, ry); ctx.lineTo(gx, ry + rh); ctx.stroke(); }
      for (let gy = ry; gy <= ry + rh; gy += s * 2) { ctx.beginPath(); ctx.moveTo(rx, gy); ctx.lineTo(rx + rw, gy); ctx.stroke(); }
    } else {
      this._drawMarbleFloor(rx, ry, rw, rh, s, isDark);
    }

    // 3. Rugs & Furniture sorted by z-order (under walls for z=0..3)
    const lv = st.layerVis || {};
    const underItems = st.items.filter(i => {
      if (i.visible === false || (i.z || 0) < 0 || (i.z || 0) >= 4) return false;
      if (i.type === 'rug' && lv.rugs === false) return false;
      if (i.type !== 'rug' && !i.type.startsWith('zone-') && lv.furniture === false) return false;
      return true;
    }).sort((a, b) => (a.z || 1) - (b.z || 1));
    for (const it of underItems) {
      const p = this.m2px(it.x, it.y, lay);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((it.angle || 0) * Math.PI / 180);
      this._drawItem(it, s, this.selected?.kind === 'item' && this.selected.id === it.id && !exportWhite, exportWhite);
      ctx.restore();
    }

    // 4. ALL Architectural Walls (every single wall is clickable & resizable!)
    if (lv.walls !== false) {
      for (const wl of (st.walls || [])) {
        const isSel = this.selected?.kind === 'wall' && this.selected.id === wl.id && !exportWhite;
        this._drawWallSegment(wl, lay, isSel, isDark);
      }
    }
    if (this.draftWall) this._drawWallSegment(this.draftWall, lay, true, isDark, true);

    // 5. Over-wall Architectural Elements (windows, doors, labels, z >= 4)
    const overItems = st.items.filter(i => {
      if (i.visible === false || (i.z || 0) < 4) return false;
      if (i.type === 'label' && lv.labels === false) return false;
      return true;
    }).sort((a, b) => (a.z || 4) - (b.z || 4));
    for (const it of overItems) {
      const p = this.m2px(it.x, it.y, lay);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((it.angle || 0) * Math.PI / 180);
      this._drawItem(it, s, this.selected?.kind === 'item' && this.selected.id === it.id && !exportWhite, exportWhite);
      ctx.restore();
    }

    // 6. Live Clearances & Ruler
    if (st.showDims && this.selected?.kind === 'item' && !exportWhite) {
      const sel = st.items.find(i => i.id === this.selected.id);
      if (sel && sel.visible !== false && !sel.type.startsWith('zone-')) {
        this._drawClearances(sel, lay, rx, ry, rw, rh);
      }
    }
    if (this.measurePts) this._drawRuler(this.measurePts, lay);
    if (!exportWhite && this.cameraPin) this._drawCameraPin(lay);
    if (!exportWhite) this.cb.onAfterDraw?.();
  }

  getSelectedScreenAnchor() {
    if (!this.selected || this.gesture) return null;
    const st = this.cb.getState();
    const lay = this.computeLayout();
    if (this.selected.kind === 'wall') {
      const wl = (st.walls || []).find(w => w.id === this.selected.id);
      if (!wl) return null;
      const p1 = this.m2px(wl.x1, wl.y1, lay), p2 = this.m2px(wl.x2, wl.y2, lay);
      return { x: (p1.x + p2.x) / 2, y: Math.min(p1.y, p2.y) - 18 };
    }
    const it = (st.items || []).find(i => i.id === this.selected.id);
    if (!it || it.visible === false) return null;
    const p = this.m2px(it.x, it.y, lay);
    const halfH = (Math.max(it.w, it.h) * lay.scale) / 2;
    return { x: p.x, y: p.y - halfH - 16 };
  }

  commitDraftWallWithLength(meters) {
    if (!this.draftWall || !Number.isFinite(meters) || meters < 0.15) return false;
    const dx = this.draftWall.x2 - this.draftWall.x1;
    const dy = this.draftWall.y2 - this.draftWall.y1;
    const ang = (Math.hypot(dx, dy) > 0.02) ? Math.atan2(dy, dx) : 0;
    this.draftWall.x2 = +(this.draftWall.x1 + Math.cos(ang) * meters).toFixed(2);
    this.draftWall.y2 = +(this.draftWall.y1 + Math.sin(ang) * meters).toFixed(2);
    const st = this.cb.getState();
    st.walls = st.walls || [];
    st.walls.push(this.draftWall);
    this.selected = { kind: 'wall', id: this.draftWall.id };
    this.draftWall = null;
    this.gesture = null;
    this.cb.onDraftWall?.(null);
    this.cb.onSelect?.(this.selected);
    this.cb.onCommit?.();
    this.cb.onToast?.(`دیوار ${meters.toFixed(2)} متری رسم شد`);
    this.draw();
    return true;
  }

  _drawCameraPin(lay) {
    const ctx = this.ctx;
    const cp = this.m2px(this.cameraPin.x, this.cameraPin.y, lay);
    const ang = this.cameraPin.angle || 0;
    const coneR = 54;
    ctx.save();
    ctx.translate(cp.x, cp.y);
    ctx.rotate(ang);
    // Translucent Coohom-style 3D viewing cone
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, coneR);
    grad.addColorStop(0, 'rgba(14, 165, 233, 0.36)');
    grad.addColorStop(1, 'rgba(14, 165, 233, 0.04)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, coneR, -0.46, 0.46); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(-0.46) * coneR, Math.sin(-0.46) * coneR);
    ctx.moveTo(0, 0); ctx.lineTo(Math.cos(0.46) * coneR, Math.sin(0.46) * coneR); ctx.stroke();
    // Draggable aim handle at front of cone
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(coneR * 0.86, 0, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Camera eye center dot
    ctx.shadowColor = 'rgba(14, 165, 233, 0.45)'; ctx.shadowBlur = 8;
    ctx.fillStyle = '#0284c7'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 7.5px Tahoma, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.rotate(-ang);
    ctx.fillText('3D', 0, 0.5);
    ctx.restore();
  }

  _hitCameraPin(px, py, lay) {
    if (!this.cameraPin) return null;
    const cp = this.m2px(this.cameraPin.x, this.cameraPin.y, lay);
    const ang = this.cameraPin.angle || 0;
    const tipX = cp.x + Math.cos(ang) * 46.5;
    const tipY = cp.y + Math.sin(ang) * 46.5;
    if (Math.hypot(px - tipX, py - tipY) <= 16) return 'aim';
    if (Math.hypot(px - cp.x, py - cp.y) <= 18) return 'body';
    return null;
  }

  _drawMarbleFloor(x, y, w, h, s, isDark) {
    const ctx = this.ctx;
    ctx.save();
    // Soft exterior shadow under the whole floor slab
    ctx.shadowColor = isDark ? 'rgba(0,0,0,0.5)' : 'rgba(15,23,42,0.12)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = isDark ? '#1e232c' : '#f1f2f4';
    ctx.fillRect(x, y, w, h);
    ctx.shadowColor = 'transparent';

    // Large-format 1m x 1m marble slab grid
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.055)' : 'rgba(100,116,139,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = s; gx < w; gx += s) { ctx.moveTo(x + gx, y); ctx.lineTo(x + gx, y + h); }
    for (let gy = s; gy < h; gy += s) { ctx.moveTo(x, y + gy); ctx.lineTo(x + w, y + gy); }
    ctx.stroke();

    // Organic porcelain marble veins
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const sy = y + (h / 8) * i + 10;
      ctx.moveTo(x + 2, sy);
      ctx.bezierCurveTo(x + w * 0.3, sy + 20, x + w * 0.68, sy - 16, x + w - 2, sy + 12);
    }
    ctx.stroke();

    // Soft warm daylight glow streaming in from the right-side windows!
    const sunGrad = ctx.createLinearGradient(x + w, y, x + w * 0.35, y);
    sunGrad.addColorStop(0, isDark ? 'rgba(255, 232, 195, 0.06)' : 'rgba(255, 246, 224, 0.55)');
    sunGrad.addColorStop(1, 'rgba(255, 246, 224, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  _drawWallSegment(wl, lay, isSel, isDark, isDraft = false) {
    const ctx = this.ctx;
    const p1 = this.m2px(wl.x1, wl.y1, lay), p2 = this.m2px(wl.x2, wl.y2, lay);
    const lenM = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
    const thickPx = Math.max(5, (wl.thickness || 0.16) * lay.scale);

    ctx.save();
    ctx.lineCap = 'round';
    if (!isDraft) {
      ctx.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.16)';
      ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    }
    // Outer wall stroke
    ctx.strokeStyle = isSel ? '#d95d39' : (isDark ? '#d6dde8' : '#1d2228');
    ctx.lineWidth = thickPx;
    if (isDraft) ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    ctx.shadowColor = 'transparent';

    // Inner architectural bevel fill line
    if (!isDraft && thickPx >= 6) {
      ctx.strokeStyle = isSel ? '#f08663' : (isDark ? '#8e99aa' : '#3d4550');
      ctx.lineWidth = Math.max(1.5, thickPx * 0.32);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    ctx.setLineDash([]);

    if (isSel || isDraft) {
      for (const pt of [p1, p2]) {
        ctx.fillStyle = 'rgba(217, 93, 57, 0.24)';
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#d95d39'; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
      const deg = Math.round((Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1) * 180 / Math.PI + 360) % 180);
      const txt = isDraft ? `${lenM.toFixed(2)}m · ${deg}°` : `${lenM.toFixed(2)}m`;
      ctx.font = 'bold 11px Tahoma, sans-serif';
      const tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = isDraft ? '#1d4ed8' : '#d95d39';
      ctx.beginPath(); ctx.roundRect(midX - tw / 2, midY - 24, tw, 20, 999); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, midX, midY - 14);
    } else if (lenM >= 1.5) {
      const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
      const isVert = Math.abs(p2.y - p1.y) > Math.abs(p2.x - p1.x);
      const bx = isVert ? midX + 20 : midX, by = isVert ? midY : midY - 14;
      const txt = `${lenM.toFixed(1)}m`;
      ctx.font = 'bold 9.5px Tahoma, sans-serif';
      const tw = ctx.measureText(txt).width + 10;
      ctx.fillStyle = isDark ? 'rgba(20,24,32,0.85)' : 'rgba(255,255,255,0.88)';
      ctx.beginPath(); ctx.roundRect(bx - tw / 2, by - 8, tw, 16, 999); ctx.fill();
      ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx, by);
    }
    ctx.restore();
  }

  _drawRug(it, w, h, s) {
    const ctx = this.ctx;
    const styles = {
      'vintage-sage':  { bg: '#ece5d6', border: '#5c7864', motif: '#4e6b57', accent: '#c9623c' },
      'sultan-terra':  { bg: '#f2ead9', border: '#b85630', motif: '#c85a32', accent: '#486c60' },
      'ivory-minimal': { bg: '#f6f2ea', border: '#c4b8a4', motif: '#b5a996', accent: '#cfc5b4' },
      'sage-modern':   { bg: '#d7e0d8', border: '#617c67', motif: '#4d6a54', accent: '#c8734d' },
      'warm-greige':   { bg: '#e1dbd1', border: '#8c8173', motif: '#796f62', accent: '#b86c4b' }
    };
    const st = styles[it.rugStyle] || styles['vintage-sage'];

    ctx.shadowColor = 'rgba(15,23,42,0.14)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
    ctx.fillStyle = st.bg; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';

    // Delicate woven fringes
    ctx.strokeStyle = 'rgba(175,165,146,0.85)'; ctx.lineWidth = 1;
    const step = Math.max(3.5, s * 0.085);
    ctx.beginPath();
    for (let fx = -w / 2 + 2; fx < w / 2 - 2; fx += step) {
      ctx.moveTo(fx, -h / 2); ctx.lineTo(fx, -h / 2 - 3.5);
      ctx.moveTo(fx, h / 2);  ctx.lineTo(fx, h / 2 + 3.5);
    }
    ctx.stroke();

    // If user selected a real rug photo, render the cropped real rug cleanly!
    if (it.rugImage) {
      if (!this._rugImgCache) this._rugImgCache = new Map();
      let img = this._rugImgCache.get(it.rugImage);
      if (!img) {
        img = new Image();
        img.onload = () => this.draw();
        img.src = it.rugImage;
        this._rugImgCache.set(it.rugImage, img);
      }
      if (img.complete && img.naturalWidth > 0) {
        const [cx, cy, cw, ch] = Array.isArray(it.rugCrop) ? it.rugCrop : [0, 0, 1, 1];
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(
          img,
          img.naturalWidth * cx, img.naturalHeight * cy,
          img.naturalWidth * cw, img.naturalHeight * ch,
          -w / 2, -h / 2, w, h
        );
        ctx.restore();
        return;
      }
    }

    // Ornate double Persian border
    const b1 = Math.min(11, Math.min(w, h) * 0.085);
    const b2 = b1 + Math.min(6, Math.min(w, h) * 0.045);
    ctx.strokeStyle = st.border; ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.6; ctx.strokeRect(-w / 2 + b1, -h / 2 + b1, w - b1 * 2, h - b1 * 2);
    ctx.lineWidth = 0.9; ctx.strokeRect(-w / 2 + b2, -h / 2 + b2, w - b2 * 2, h - b2 * 2);

    // Stylized cypress-tree & floral diamond field
    ctx.globalAlpha = 0.42;
    const cols = Math.max(3, Math.round(w / (s * 0.65)));
    const rows = Math.max(3, Math.round(h / (s * 0.72)));
    const cellW = (w - b2 * 2.5) / cols, cellH = (h - b2 * 2.5) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const mx = -w / 2 + b2 * 1.25 + cellW * (c + 0.5);
        const my = -h / 2 + b2 * 1.25 + cellH * (r + 0.5);
        ctx.fillStyle = (r + c) % 2 === 0 ? st.motif : st.accent;
        ctx.beginPath();
        ctx.moveTo(mx, my - cellH * 0.28);
        ctx.lineTo(mx + cellW * 0.14, my);
        ctx.lineTo(mx, my + cellH * 0.28);
        ctx.lineTo(mx - cellW * 0.14, my);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  _roundRect(x, y, w, h, r = 6) {
    this.ctx.beginPath();
    if (this.ctx.roundRect) this.ctx.roundRect(x, y, w, h, r);
    else this.ctx.rect(x, y, w, h);
  }

  _drawItem(it, s, isSel, exportWhite) {
    const ctx = this.ctx;
    const w = it.w * s, h = it.h * s;
    const primaryCol = '#d95d39';
    const isDark = !exportWhite && document.body.classList.contains('dark');

    ctx.save();

    if (it.type.startsWith('zone-')) {
      ctx.fillStyle = isDark ? (it.type === 'zone-kitchen' ? '#24201b' : '#181c23') : it.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      if (it.type === 'zone-terrace') {
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
        ctx.lineWidth = 1;
        for (let ty = -h / 2; ty < h / 2; ty += s * 0.4) {
          ctx.beginPath(); ctx.moveTo(-w / 2, ty); ctx.lineTo(w / 2, ty); ctx.stroke();
        }
      }
      ctx.strokeStyle = isSel ? primaryCol : (isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)');
      ctx.lineWidth = isSel ? 2.4 : 1.1;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      const areaM2 = (it.w * it.h).toFixed(1);
      ctx.fillStyle = isDark ? '#9aa5b5' : '#64748b';
      ctx.font = `bold ${Math.max(10, Math.min(12.5, s * 0.25))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(it.name, 0, -6);
      ctx.fillStyle = isDark ? 'rgba(154,165,181,0.72)' : 'rgba(100,116,139,0.78)';
      ctx.font = `600 ${Math.max(8.5, Math.min(10.5, s * 0.20))}px Tahoma, sans-serif`;
      ctx.fillText(`${areaM2} m²`, 0, 8);
      ctx.restore();
      return;
    }

    if (it.type === 'rug') {
      this._drawRug(it, w, h, s);
      if (isSel) { ctx.strokeStyle = primaryCol; ctx.lineWidth = 2.4; ctx.strokeRect(-w / 2, -h / 2, w, h); }
      ctx.fillStyle = '#4a4235';
      ctx.font = `bold ${Math.max(8.5, Math.min(10.5, s * 0.21))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`${it.name} (${it.w.toFixed(1)}×${it.h.toFixed(1)}m)`, 0, -h / 2 + 12);
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (it.type === 'pool') {
      ctx.fillStyle = '#e2dcd0';
      this._roundRect(-w / 2, -h / 2, w, h, 8); ctx.fill();
      ctx.fillStyle = '#38bdf8';
      this._roundRect(-w / 2 + 5, -h / 2 + 5, Math.max(4, w - 10), Math.max(4, h - 10), 5); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.2;
      for (let py = -h / 2 + 12; py < h / 2 - 8; py += 12) {
        ctx.beginPath(); ctx.moveTo(-w / 2 + 10, py); ctx.quadraticCurveTo(0, py + 4, w / 2 - 10, py); ctx.stroke();
      }
      ctx.strokeStyle = isSel ? primaryCol : '#0284c7'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      this._roundRect(-w / 2, -h / 2, w, h, 8); ctx.stroke();
      ctx.fillStyle = '#0c4a6e'; ctx.font = `bold ${Math.max(9, Math.min(12, s * 0.25))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(it.name, 0, 0);
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (it.type === 'gazebo') {
      ctx.fillStyle = '#b47b4e';
      this._roundRect(-w / 2, -h / 2, w, h, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,245,230,0.45)'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, -h / 2 + 4); ctx.lineTo(w / 2 - 4, h / 2 - 4);
      ctx.moveTo(w / 2 - 4, -h / 2 + 4); ctx.lineTo(-w / 2 + 4, h / 2 - 4);
      ctx.stroke();
      ctx.strokeStyle = isSel ? primaryCol : '#6b4423'; ctx.lineWidth = isSel ? 2.4 : 1.5;
      this._roundRect(-w / 2, -h / 2, w, h, 10); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(9, Math.min(11.5, s * 0.24))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(it.name, 0, 0);
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (it.type === 'tree') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = '#2f6f44';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3f8c58';
      ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.18, r * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b4328';
      ctx.beginPath(); ctx.arc(0, 0, Math.max(2, r * 0.16), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = isSel ? primaryCol : '#1b4328'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (it.type === 'villa') {
      ctx.fillStyle = '#efe9df';
      this._roundRect(-w / 2, -h / 2, w, h, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(100,85,70,0.35)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
      ctx.strokeStyle = isSel ? primaryCol : '#6b5f52'; ctx.lineWidth = isSel ? 2.6 : 2;
      this._roundRect(-w / 2, -h / 2, w, h, 5); ctx.stroke();
      ctx.fillStyle = '#3d352d'; ctx.font = `bold ${Math.max(10, Math.min(13, s * 0.28))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${it.name} (${it.w.toFixed(1)}×${it.h.toFixed(1)}m)`, 0, 0);
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (it.type === 'path') {
      ctx.fillStyle = '#d6cfc2';
      this._roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill();
      ctx.strokeStyle = isSel ? primaryCol : '#948b7c'; ctx.lineWidth = isSel ? 2.2 : 1.1;
      this._roundRect(-w / 2, -h / 2, w, h, 4); ctx.stroke();
      if (isSel && !it.locked && !exportWhite) this._drawResizeHandle(w, h);
      ctx.restore();
      return;
    }

    if (!['window', 'window-terrace', 'door', 'glass-door', 'glass-wall', 'label'].includes(it.type)) {
      ctx.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.16)';
      ctx.shadowBlur = 9; ctx.shadowOffsetY = 3;
    }

    if (it.type === 'sofa' || it.type === 'sofa-console') {
      const horiz = w >= h;
      const bw = horiz ? w : h, bh = horiz ? h : w;
      ctx.save();
      if (!horiz) ctx.rotate(-Math.PI / 2);
      // Plush cream bouclé sofa body
      ctx.fillStyle = it.color;
      ctx.strokeStyle = isSel ? primaryCol : '#9c9181';
      ctx.lineWidth = isSel ? 2.4 : 1.2;
      ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 10); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';

      // Planner 5D top-down sculpted sofa: backrest bolsters + individual seat cushions + armrests
      const armW = Math.min(bw * 0.11, 0.20 * s);
      const backD = bh * 0.27;
      ctx.fillStyle = 'rgba(15,23,42,0.065)';
      ctx.beginPath(); ctx.roundRect(-bw / 2 + 2, -bh / 2 + 2, bw - 4, backD, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(120,108,94,0.30)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(-bw / 2 + 2, -bh / 2 + 2, armW, bh - 4, 6); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(bw / 2 - armW - 2, -bh / 2 + 2, armW, bh - 4, 6); ctx.fill(); ctx.stroke();

      const innerW = bw - armW * 2 - 6;
      if (it.type === 'sofa-console') {
        const cw = Math.min(innerW * 0.26, 0.60 * s);
        const sideW = (innerW - cw) / 2 - 2;
        ctx.strokeStyle = 'rgba(120,108,94,0.34)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-innerW / 2, -bh / 2 + backD + 2, sideW, bh - backD - 6, 5);
        ctx.roundRect(cw / 2 + 2, -bh / 2 + backD + 2, sideW, bh - backD - 6, 5);
        ctx.stroke();
        ctx.fillStyle = '#a67146'; ctx.strokeStyle = '#6b4223'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(-cw / 2, -bh / 2 + 3, cw, bh - 6, 4); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f5f1e8'; ctx.beginPath(); ctx.arc(0, 2, Math.min(cw, bh) * 0.26, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#d4aa4c'; ctx.beginPath(); ctx.arc(2, 1, Math.min(cw, bh) * 0.12, 0, Math.PI * 2); ctx.fill();
      } else {
        const seats = bw >= 2.1 * s ? 3 : 2;
        const sw = innerW / seats;
        ctx.strokeStyle = 'rgba(120,108,94,0.34)'; ctx.lineWidth = 1;
        for (let si = 0; si < seats; si++) {
          ctx.beginPath();
          ctx.roundRect(-innerW / 2 + si * sw + 1, -bh / 2 + backD + 2, sw - 2, bh - backD - 6, 5);
          ctx.stroke();
        }
      }
      // Terracotta throw pillows
      ctx.fillStyle = '#d45e36';
      const pw = Math.min(bw * 0.14, 0.32 * s), ph = Math.min(bh * 0.22, 0.18 * s);
      ctx.save(); ctx.translate(-bw / 2 + armW + pw * 0.72, -bh / 2 + bh * 0.35); ctx.rotate(0.24);
      ctx.beginPath(); ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 4); ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(bw / 2 - armW - pw * 0.72, -bh / 2 + bh * 0.35); ctx.rotate(-0.24);
      ctx.beginPath(); ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 4); ctx.fill(); ctx.restore();
      ctx.restore();
    } else if (it.type === 'armchair') {
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#82381d'; ctx.lineWidth = isSel ? 2.4 : 1.2;
      ctx.beginPath(); ctx.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 10); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#8b562e';
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2 + 2, Math.max(4.5, w * 0.13), h - 4, 3); ctx.fill();
      ctx.beginPath(); ctx.roundRect(w / 2 - Math.max(4.5, w * 0.13), -h / 2 + 2, Math.max(4.5, w * 0.13), h - 4, 3); ctx.fill();
      ctx.fillStyle = '#f6f2e9'; ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.roundRect(-w * 0.28, -h * 0.34, w * 0.56, h * 0.27, 5); ctx.fill(); ctx.stroke();
    } else if (it.type === 'coffee') {
      const r1 = Math.min(w, h) * 0.45;
      ctx.fillStyle = '#d45e36'; ctx.strokeStyle = isSel ? primaryCol : '#7a351b'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.arc(-w * 0.17, h * 0.06, r1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#a86e42'; ctx.beginPath(); ctx.arc(-w * 0.17, h * 0.06, r1 * 0.82, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9c643b'; ctx.strokeStyle = isSel ? primaryCol : '#633c1f'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(w * 0.18, -h * 0.05, r1 * 0.92, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#b98052'; ctx.beginPath(); ctx.arc(w * 0.18, -h * 0.05, r1 * 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#473022'; ctx.beginPath(); ctx.arc(w * 0.20, -h * 0.07, r1 * 0.2, 0, Math.PI * 2); ctx.fill();
    } else if (it.type === 'dining') {
      const horiz = w >= h;
      const bw = horiz ? w : h, bh = horiz ? h : w;
      ctx.save();
      if (!horiz) ctx.rotate(-Math.PI / 2);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ebe4d8'; ctx.strokeStyle = '#a39989'; ctx.lineWidth = 1;
      const chW = Math.min(bw * 0.2, 0.42 * s), chD = Math.min(bh * 0.34, 0.36 * s);
      for (const cx of [-bw * 0.30, 0, bw * 0.30]) {
        ctx.beginPath(); ctx.roundRect(cx - chW / 2, -bh / 2 - chD * 0.65, chW, chD, 5); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(cx - chW / 2, bh / 2 - chD * 0.35, chW, chD, 5); ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.roundRect(-bw / 2 - chD * 0.65, -chW / 2, chD, chW, 5); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(bw / 2 - chD * 0.35, -chW / 2, chD, chW, 5); ctx.fill(); ctx.stroke();

      ctx.shadowColor = 'rgba(15,23,42,0.22)'; ctx.shadowBlur = 9;
      ctx.fillStyle = '#9c663d'; ctx.strokeStyle = isSel ? primaryCol : '#5c381c'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 6); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-bw / 2 + 6, -bh * 0.18); ctx.lineTo(bw / 2 - 6, -bh * 0.18);
      ctx.moveTo(-bw / 2 + 6, bh * 0.18);  ctx.lineTo(bw / 2 - 6, bh * 0.18);
      ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8.5, Math.min(11, s * 0.21))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
      ctx.restore();
    } else if (it.type === 'island') {
      ctx.fillStyle = '#b47b4e'; ctx.strokeStyle = isSel ? primaryCol : '#6e4524'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(w * 0.16, -h / 2 + 4); ctx.lineTo(w * 0.16, h / 2 - 4); ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      if (h > w * 1.4) ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8.5, Math.min(11, s * 0.21))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
      ctx.restore();
    } else if (it.type === 'cabinet') {
      // Detailed Kitchen Cabinet Run (shows stove burners + double sink OR fridge + coffee bar!)
      ctx.fillStyle = '#dfd6c7'; ctx.strokeStyle = isSel ? primaryCol : '#9a8c7a'; ctx.lineWidth = isSel ? 2.4 : 1.2;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      if (it.id === 'cab-stove' && w > h) {
        // 4-burner black glass stovetop on left
        const sw = Math.min(w * 0.24, 0.72 * s), sh = h * 0.72;
        ctx.fillStyle = '#181c22'; ctx.beginPath(); ctx.roundRect(-w * 0.32, -sh / 2, sw, sh, 3); ctx.fill();
        ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1;
        for (const bx of [0.28, 0.72]) for (const by of [-0.22, 0.22]) {
          ctx.beginPath(); ctx.arc(-w * 0.32 + sw * bx, sh * by, Math.min(sw, sh) * 0.14, 0, Math.PI * 2); ctx.stroke();
        }
        // Double stainless sink on right
        const skw = Math.min(w * 0.26, 0.8 * s), skh = h * 0.68;
        ctx.fillStyle = '#cbd5e1'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(w * 0.12, -skh / 2, skw, skh, 3); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.12 + skw / 2, -skh / 2 + 2); ctx.lineTo(w * 0.12 + skw / 2, skh / 2 - 2); ctx.stroke();
      } else if (it.id === 'cab-right' && h > w) {
        // Dark silver fridge section + warm wood coffee bar
        ctx.fillStyle = '#64748b'; ctx.fillRect(-w * 0.42, -h * 0.15, w * 0.84, h * 0.34);
        ctx.fillStyle = '#9c663d'; ctx.fillRect(-w * 0.42, -h * 0.48, w * 0.84, h * 0.28);
      } else {
        ctx.save(); if (h > w * 1.5 && w < 42) ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = '#475569'; ctx.font = `bold ${Math.max(8, Math.min(10.5, s * 0.21))}px Tahoma, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0); ctx.restore();
      }
    } else if (it.type === 'tv') {
      ctx.fillStyle = '#9c663d'; ctx.strokeStyle = isSel ? primaryCol : '#4f321c'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#111418'; ctx.fillRect(-w * 0.38, h * 0.16, w * 0.76, Math.max(4.5, h * 0.24));
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8, Math.min(10.5, s * 0.2))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TV', 0, -h * 0.12);
    } else if (it.type === 'stool') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#7a351b'; ctx.lineWidth = isSel ? 2.4 : 1.2;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#6b3e20'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.84, -Math.PI * 0.4, Math.PI * 0.4); ctx.stroke();
    } else if (it.type === 'plant') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = '#ebe4d8'; ctx.strokeStyle = isSel ? primaryCol : '#8c8376'; ctx.lineWidth = isSel ? 2.2 : 1.2;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      for (let a = 0; a < 7; a++) {
        ctx.save(); ctx.rotate((a * Math.PI * 2) / 7);
        ctx.fillStyle = a % 2 === 0 ? '#4d7c5b' : '#355c42';
        ctx.beginPath(); ctx.ellipse(r * 0.48, 0, r * 0.48, r * 0.21, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (it.type === 'lamp') {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = 'rgba(250, 215, 130, 0.35)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f5eedc'; ctx.strokeStyle = isSel ? primaryCol : '#b39a68'; ctx.lineWidth = isSel ? 2.2 : 1.4;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (it.type === 'bed' || it.type === 'bed-single') {
      // Planner 5D luxury top-down bed: wood frame + headboard + stitched pillows + folded duvet + throw
      ctx.fillStyle = '#9c663d'; ctx.strokeStyle = isSel ? primaryCol : '#633c1f'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 7); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#6b4223';
      ctx.beginPath(); ctx.roundRect(-w / 2 - 1, -h / 2, w + 2, Math.max(5, h * 0.08), 3); ctx.fill();
      ctx.fillStyle = '#faf8f4';
      ctx.beginPath(); ctx.roundRect(-w / 2 + 3, -h / 2 + Math.max(5, h * 0.08), w - 6, h - Math.max(8, h * 0.11), 5); ctx.fill();
      ctx.fillStyle = '#ebe4d6'; ctx.strokeStyle = 'rgba(120,108,94,0.28)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(-w / 2 + 3, -h * 0.10, w - 6, h * 0.56, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d45e36'; ctx.globalAlpha = 0.72;
      ctx.beginPath(); ctx.roundRect(-w / 2 + 3, h * 0.25, w - 6, h * 0.20, 3); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
      if (it.type === 'bed-single') {
        ctx.beginPath(); ctx.roundRect(-w * 0.32, -h * 0.37, w * 0.64, h * 0.21, 5); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.roundRect(-w * 0.42, -h * 0.37, w * 0.38, h * 0.21, 5); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(w * 0.04, -h * 0.37, w * 0.38, h * 0.21, 5); ctx.fill(); ctx.stroke();
      }
    } else if (it.type === 'sofa-l') {
      const mainD = Math.min(h * 0.5, 0.92 * s), chW = Math.min(w * 0.38, 0.95 * s);
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : '#8c8070'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(w / 2 - chW, h / 2); ctx.lineTo(w / 2 - chW, -h / 2 + mainD);
      ctx.lineTo(-w / 2, -h / 2 + mainD); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(15,23,42,0.08)';
      ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, mainD * 0.28);
    } else if (it.type === 'shower') {
      ctx.fillStyle = '#f1f5f9'; ctx.strokeStyle = isSel ? primaryCol : '#334155'; ctx.lineWidth = isSel ? 2.4 : 1.6;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(15,23,42,0.22)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2); ctx.stroke();
      ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(0, 0, Math.max(3, Math.min(w, h) * 0.08), 0, Math.PI * 2); ctx.fill();
    } else if (it.type === 'toilet') {
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = isSel ? primaryCol : '#64748b'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w * 0.44, -h * 0.48, w * 0.88, h * 0.28, 3); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, h * 0.10, w * 0.40, h * 0.36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (it.type === 'vanity') {
      ctx.fillStyle = '#b47b4e'; ctx.strokeStyle = isSel ? primaryCol : '#6e4524'; ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(0, 0, w * 0.28, h * 0.34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (it.type === 'window' || it.type === 'window-terrace') {
      // Crisp Planner 5D architectural double-glazed window symbol
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = isSel ? primaryCol : '#334155'; ctx.lineWidth = isSel ? 2.4 : 1.4;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = it.type === 'window-terrace' ? 'rgba(14,165,233,0.45)' : 'rgba(56,189,248,0.42)';
      if (h >= w) {
        ctx.fillRect(-w * 0.28, -h / 2 + 1, w * 0.56, h - 2);
        ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2); ctx.stroke();
      } else {
        ctx.fillRect(-w / 2 + 1, -h * 0.28, w - 2, h * 0.56);
        ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
      }
    } else if (it.type === 'door') {
      const leaf = Math.max(w, h);
      ctx.strokeStyle = isSel ? primaryCol : '#8b5a2b'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-leaf / 2, 0); ctx.lineTo(-leaf / 2, -leaf); ctx.stroke();
      ctx.strokeStyle = isSel ? primaryCol : 'rgba(139, 90, 43, 0.5)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(-leaf / 2, 0, leaf, -Math.PI / 2, 0); ctx.stroke(); ctx.setLineDash([]);
    } else if (it.type === 'glass-door' || it.type === 'glass-wall') {
      ctx.fillStyle = it.type === 'glass-wall' ? 'rgba(15, 23, 42, 0.72)' : 'rgba(20, 28, 42, 0.88)';
      ctx.strokeStyle = isSel ? primaryCol : '#0f172a'; ctx.lineWidth = isSel ? 2.4 : 1.5;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (it.type === 'column') {
      ctx.fillStyle = isDark ? '#cbd5e1' : '#252a30'; ctx.strokeStyle = isSel ? primaryCol : '#111827'; ctx.lineWidth = isSel ? 2.5 : 1;
      ctx.fillRect(-w / 2, -h / 2, w, h); if (isSel) ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (it.type === 'radiator') {
      ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = isSel ? primaryCol : '#94a3b8'; ctx.lineWidth = isSel ? 2.2 : 1.2;
      ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (it.type === 'label') {
      ctx.fillStyle = isSel ? 'rgba(217,93,57,0.14)' : 'rgba(100,116,139,0.08)';
      ctx.strokeStyle = isSel ? primaryCol : 'transparent'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = isDark ? '#eef1f5' : '#1f2428';
      ctx.font = `bold ${Math.max(10, Math.min(13, s * 0.28))}px Tahoma, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.name, 0, 0);
    } else {
      ctx.fillStyle = it.color; ctx.strokeStyle = isSel ? primaryCol : (it.stroke || '#64748b'); ctx.lineWidth = isSel ? 2.4 : 1.3;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill(); ctx.stroke();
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
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#d95d39'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  _drawClearances(sel, lay, rx, ry, rw, rh) {
    const ctx = this.ctx, st = this.cb.getState(), s = lay.scale;
    const effW = Math.abs(sel.angle % 180) === 90 ? sel.h : sel.w;
    const effH = Math.abs(sel.angle % 180) === 90 ? sel.w : sel.h;
    const leftGap = sel.x - effW / 2, rightGap = st.room.w - (sel.x + effW / 2), botGap = st.room.h - (sel.y + effH / 2);
    ctx.save();
    ctx.strokeStyle = '#d95d39'; ctx.fillStyle = '#d95d39'; ctx.lineWidth = 1.2;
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
    ctx.strokeStyle = '#1c7c5e'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    ctx.fillStyle = '#1c7c5e';
    ctx.beginPath(); ctx.arc(p1.x, p1.y, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p2.x, p2.y, 4.5, 0, Math.PI * 2); ctx.fill();
    const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
    const txt = `${dist.toFixed(2)}m (${Math.round(dist * 100)}cm)`;
    ctx.font = 'bold 11.5px Tahoma, sans-serif';
    const tw = ctx.measureText(txt).width + 14;
    ctx.fillStyle = '#1c7c5e'; ctx.beginPath(); ctx.roundRect(midX - tw / 2, midY - 22, tw, 20, 999); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, midX, midY - 12);
    ctx.restore();
  }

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
    return Math.hypot(px - hx, py - hy) <= 20;
  }

  _hitAllItems(mx, my) {
    const sorted = [...this.cb.getState().items]
      .filter(i => i.visible !== false && !i.type.startsWith('zone-'))
      .sort((a, b) => (b.z || 1) - (a.z || 1));
    const hits = [];
    for (const it of sorted) {
      const dx = mx - it.x, dy = my - it.y;
      const rad = -(it.angle || 0) * Math.PI / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(lx) <= it.w / 2 + 0.12 && Math.abs(ly) <= it.h / 2 + 0.12) hits.push(it);
    }
    return hits;
  }

  _hitItem(mx, my) {
    return this._hitAllItems(mx, my)[0] || null;
  }

  cycleOverlap() {
    if (!this.overlapHits || this.overlapHits.length < 2) return;
    const curIdx = this.overlapHits.findIndex(it => it.id === this.selected?.id);
    const next = this.overlapHits[(curIdx + 1) % this.overlapHits.length];
    if (!next) return;
    this.selected = { kind: 'item', id: next.id };
    this.cb.onSelect?.(this.selected);
    this.draw();
  }

  _getPx(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  _bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      const p = this._getPx(e);
      this.activePointers.set(e.pointerId, p);
      if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        this.gesture = 'pinch';
        this.pinchStart = { dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y), midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2, zoom: this.zoom, pan: { ...this.pan } };
        return;
      }
      const lay = this.computeLayout(), m = this.px2m(p.x, p.y, lay);
      if (this.tool === 'measure') { this.gesture = 'measure'; this.measurePts = { x1: this.snap(m.x), y1: this.snap(m.y), x2: this.snap(m.x), y2: this.snap(m.y) }; this.draw(); return; }
      if (this.tool === 'wall') {
        const sp = this.snapPointToAnchors(m.x, m.y);
        this.gesture = 'draw-wall';
        this.draftWall = { id: 'wall-' + Date.now(), name: 'دیوار جدید', x1: sp.x, y1: sp.y, x2: sp.x, y2: sp.y, thickness: 0.16, height: this.cb.getState().room.ceilingH || 2.95, color: '#f3f1ec' };
        this.draw(); return;
      }
      const we = this._hitWallEndpoint(p.x, p.y, lay);
      if (we) { this.gesture = we.end === 'p1' ? 'drag-wall-p1' : 'drag-wall-p2'; this.origObj = { ...we.wall }; c.classList.add('dragging'); return; }
      const camHit = this._hitCameraPin(p.x, p.y, lay);
      if (camHit) {
        if (camHit === 'body') {
          const now = Date.now();
          if (now - this._lastCamTap < 360) {
            this._lastCamTap = 0;
            this.cb.onOpen3DFromPin?.(this.cameraPin);
            return;
          }
          this._lastCamTap = now;
          this.gesture = 'drag-cam';
        } else {
          this.gesture = 'aim-cam';
        }
        c.classList.add('dragging');
        return;
      }
      if (this._hitItemResize(p.x, p.y, lay)) { const sel = this.cb.getState().items.find(i => i.id === this.selected.id); this.gesture = 'resize-item'; this.origObj = { ...sel }; c.classList.add('dragging'); return; }
      const hw = this._hitWallSegment(m.x, m.y);
      if (hw) { this.selected = { kind: 'wall', id: hw.id }; this.gesture = 'drag-wall'; this.dragStartM = m; this.origObj = { ...hw }; c.classList.add('dragging'); this.cb.onSelect?.(this.selected); this.draw(); return; }
      const hits = this._hitAllItems(m.x, m.y);
      this.overlapHits = hits;
      if (hits.length > 0) {
        // Sticky-drag: if an already-selected item is among the overlapping hits, keep it selected so you can drag underneath items!
        const alreadySel = hits.find(it => this.selected?.kind === 'item' && it.id === this.selected.id);
        const hi = alreadySel || hits[0];
        this._wasAlreadySelectedOnDown = Boolean(alreadySel && hits.length > 1);
        this._downPx = p;
        this.selected = { kind: 'item', id: hi.id };
        if (!hi.locked) { this.gesture = 'drag-item'; this.dragStartM = m; this.origObj = { ...hi }; c.classList.add('dragging'); }
        else { this.gesture = 'pan'; this.dragStartPx = p; this.panStart = { ...this.pan }; }
        this.cb.onSelect?.(this.selected); this.draw(); return;
      }
      this.overlapHits = [];
      this.gesture = 'pan'; this.dragStartPx = p; this.panStart = { ...this.pan }; c.classList.add('dragging');
    });

    c.addEventListener('pointermove', e => {
      if (!this.activePointers.has(e.pointerId)) return;
      const p = this._getPx(e); this.activePointers.set(e.pointerId, p);
      if (this.gesture === 'pinch' && this.activePointers.size === 2 && this.pinchStart) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
        this.zoom = Math.max(0.4, Math.min(3.0, +(this.pinchStart.zoom * (dist / Math.max(10, this.pinchStart.dist))).toFixed(2)));
        this.pan.x = this.pinchStart.pan.x + (midX - this.pinchStart.midX);
        this.pan.y = this.pinchStart.pan.y + (midY - this.pinchStart.midY);
        this.cb.onZoomChange?.(this.zoom); this.scheduleDraw(); return;
      }
      const lay = this.computeLayout(), m = this.px2m(p.x, p.y, lay), st = this.cb.getState();
      if (this.gesture === 'drag-cam' && this.cameraPin) {
        this.cameraPin.x = +m.x.toFixed(2);
        this.cameraPin.y = +m.y.toFixed(2);
        this.scheduleDraw();
        this.cb.onCameraPinMove?.(this.cameraPin);
      } else if (this.gesture === 'aim-cam' && this.cameraPin) {
        this.cameraPin.angle = Math.atan2(m.y - this.cameraPin.y, m.x - this.cameraPin.x);
        this.scheduleDraw();
        this.cb.onCameraPinMove?.(this.cameraPin);
      } else if (this.gesture === 'measure' && this.measurePts) { this.measurePts.x2 = this.snap(m.x); this.measurePts.y2 = this.snap(m.y); this.scheduleDraw(); }
      else if (this.gesture === 'draw-wall' && this.draftWall) {
        let sp = this.snapPointToAnchors(m.x, m.y);
        if (e.shiftKey) {
          // Shift = Ortho 45°/90° lock (Coohom precision wall drawing!)
          const dx = sp.x - this.draftWall.x1, dy = sp.y - this.draftWall.y1;
          const dist = Math.hypot(dx, dy);
          const snappedAng = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          sp = {
            x: +(this.draftWall.x1 + Math.cos(snappedAng) * dist).toFixed(2),
            y: +(this.draftWall.y1 + Math.sin(snappedAng) * dist).toFixed(2)
          };
        } else {
          if (Math.abs(sp.x - this.draftWall.x1) < 0.18) sp.x = this.draftWall.x1;
          if (Math.abs(sp.y - this.draftWall.y1) < 0.18) sp.y = this.draftWall.y1;
        }
        this.draftWall.x2 = sp.x; this.draftWall.y2 = sp.y;
        this.cb.onDraftWall?.(this.draftWall);
        this.scheduleDraw();
      } else if (this.gesture === 'drag-wall-p1' || this.gesture === 'drag-wall-p2') {
        const wl = (st.walls || []).find(w => w.id === this.selected?.id); if (!wl) return;
        const sp = this.snapPointToAnchors(m.x, m.y);
        const ox = this.gesture === 'drag-wall-p1' ? wl.x2 : wl.x1, oy = this.gesture === 'drag-wall-p1' ? wl.y2 : wl.y1;
        if (Math.abs(sp.x - ox) < 0.18) sp.x = ox; if (Math.abs(sp.y - oy) < 0.18) sp.y = oy;
        if (this.gesture === 'drag-wall-p1') { wl.x1 = sp.x; wl.y1 = sp.y; } else { wl.x2 = sp.x; wl.y2 = sp.y; }
        this.cb.onChange?.(); this.scheduleDraw();
      } else if (this.gesture === 'drag-wall' && this.origObj) {
        const wl = (st.walls || []).find(w => w.id === this.selected?.id); if (!wl) return;
        const dx = this.snap(m.x - this.dragStartM.x), dy = this.snap(m.y - this.dragStartM.y);
        wl.x1 = +(this.origObj.x1 + dx).toFixed(2); wl.y1 = +(this.origObj.y1 + dy).toFixed(2);
        wl.x2 = +(this.origObj.x2 + dx).toFixed(2); wl.y2 = +(this.origObj.y2 + dy).toFixed(2);
        this.cb.onChange?.(); this.scheduleDraw();
      } else if (this.gesture === 'drag-item' && this.origObj) {
        const sel = st.items.find(i => i.id === this.selected?.id); if (!sel) return;
        sel.x = this.snap(this.origObj.x + (m.x - this.dragStartM.x));
        sel.y = this.snap(this.origObj.y + (m.y - this.dragStartM.y));
        this.cb.onChange?.(); this.scheduleDraw();
      } else if (this.gesture === 'resize-item' && this.origObj) {
        const sel = st.items.find(i => i.id === this.selected?.id); if (!sel) return;
        const dx = m.x - sel.x, dy = m.y - sel.y, rad = -(sel.angle || 0) * Math.PI / 180;
        sel.w = Math.max(0.2, this.snap(Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad)) * 2));
        sel.h = Math.max(0.2, this.snap(Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad)) * 2));
        this.cb.onChange?.(); this.scheduleDraw();
      } else if (this.gesture === 'pan') {
        this.pan.x = this.panStart.x + (p.x - this.dragStartPx.x);
        this.pan.y = this.panStart.y + (p.y - this.dragStartPx.y);
        this.scheduleDraw();
      }
    });

    const endPtr = e => {
      this.activePointers.delete(e.pointerId);
      if (this.gesture === 'draw-wall' && this.draftWall) {
        const len = Math.hypot(this.draftWall.x2 - this.draftWall.x1, this.draftWall.y2 - this.draftWall.y1);
        if (len >= 0.25) {
          const st = this.cb.getState(); st.walls = st.walls || []; st.walls.push(this.draftWall);
          this.selected = { kind: 'wall', id: this.draftWall.id };
          this.cb.onSelect?.(this.selected); this.cb.onCommit?.();
          this.cb.onToast?.(`دیوار ${len.toFixed(2)} متری رسم شد 🧱`);
        }
        this.draftWall = null; this.cb.onDraftWall?.(null); this.draw();
      } else if (['drag-item', 'resize-item', 'drag-wall', 'drag-wall-p1', 'drag-wall-p2'].includes(this.gesture)) {
        const upPx = this._getPx(e);
        const movedPx = this._downPx ? Math.hypot(upPx.x - this._downPx.x, upPx.y - this._downPx.y) : 99;
        if (this.gesture === 'drag-item' && this._wasAlreadySelectedOnDown && movedPx < 6 && this.overlapHits?.length > 1) {
          // Quick tap on same overlapping stack cycles cleanly to the item underneath!
          this.cycleOverlap();
        } else {
          this.cb.onCommit?.();
        }
        this._wasAlreadySelectedOnDown = false;
      }
      if (this.activePointers.size === 0) { this.gesture = null; this.pinchStart = null; c.classList.remove('dragging'); this.cb.onAfterDraw?.(); }
    };
    c.addEventListener('pointerup', endPtr);
    c.addEventListener('pointercancel', endPtr);
    c.addEventListener('wheel', e => { e.preventDefault(); this.setZoom(this.zoom + (e.deltaY < 0 ? 0.1 : -0.1)); }, { passive: false });
    c.addEventListener('contextmenu', e => {
      e.preventDefault();
      const p = this._getPx(e), lay = this.computeLayout(), m = this.px2m(p.x, p.y, lay);
      const hi = this._hitItem(m.x, m.y);
      if (hi) {
        this.selected = { kind: 'item', id: hi.id };
        this.cb.onSelect?.(this.selected);
        this.draw();
        this.cb.onContextMenu?.({ clientX: e.clientX, clientY: e.clientY, target: { kind: 'item', id: hi.id } });
        return;
      }
      const hw = this._hitWallSegment(m.x, m.y);
      if (hw) {
        this.selected = { kind: 'wall', id: hw.id };
        this.cb.onSelect?.(this.selected);
        this.draw();
        this.cb.onContextMenu?.({ clientX: e.clientX, clientY: e.clientY, target: { kind: 'wall', id: hw.id } });
        return;
      }
      this.cb.onContextMenu?.({ clientX: e.clientX, clientY: e.clientY, target: { kind: 'canvas' } });
    });
  }

  captureDataURL() { this.draw(true); const url = this.canvas.toDataURL('image/png'); this.draw(false); return url; }
}
