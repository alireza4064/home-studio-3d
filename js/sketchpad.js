// Interactive Quick Sketch-to-2D/3D Floor Plan Drawer
// Lets users freely sketch walls, doors, windows & room stamps on a snapped grid,
// then converts the sketch directly into an editable 2D/3D Home Studio plan.

export function initSketchpad({ onComplete, onToast }) {
  const modal = document.getElementById('modalSketchpad');
  const canvas = document.getElementById('sketchCanvas');
  if (!modal || !canvas) return { open: () => {} };
  const ctx = canvas.getContext('2d');

  let tool = 'line'; // 'line' | 'door' | 'window' | 'stamp'
  let activeStamp = '';
  let gridMeters = 0.5; // each 20px grid cell = 0.5m (40px/m) or 1.0m (20px/m)
  let strokes = [];
  let drawing = false;
  let current = null;

  const isDark = () => document.body.classList.contains('dark');
  const pxPerMeter = () => (gridMeters === 0.5 ? 40 : 20);

  function snapCoord(v) {
    return Math.round(v / 10) * 10;
  }

  function getPos(e) {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.width / r.width);
    const y = (e.clientY - r.top) * (canvas.height / r.height);
    return { x: snapCoord(x), y: snapCoord(y) };
  }

  function drawBase(g, forExport = false) {
    const dark = !forExport && isDark();
    g.fillStyle = dark ? '#151820' : '#faf9f5';
    g.fillRect(0, 0, canvas.width, canvas.height);

    // 20px snapped architectural grid
    g.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
    g.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 20) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, canvas.height); g.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 20) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(canvas.width, y); g.stroke();
    }
    // Major 100px grid lines
    g.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.11)';
    for (let x = 0; x <= canvas.width; x += 100) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, canvas.height); g.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 100) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(canvas.width, y); g.stroke();
    }

    if (strokes.length === 0 && !current) {
      g.fillStyle = dark ? 'rgba(255,255,255,0.34)' : 'rgba(15,23,42,0.34)';
      g.font = 'bold 14px Tahoma, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('دیوارهای نقشه را با کشیدن روی صفحه رسم کنید — سپس برچسب اتاق‌ها را بگذارید', canvas.width / 2, canvas.height / 2);
    }
  }

  function drawStroke(g, s, forExport = false) {
    const dark = !forExport && isDark();
    const ppm = pxPerMeter();

    if (s.type === 'line' || s.type === 'door' || s.type === 'window') {
      const lenM = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / ppm;
      g.strokeStyle = s.type === 'line' ? '#d95d39' : s.type === 'door' ? '#0284c7' : '#06b6d4';
      g.lineWidth = s.type === 'line' ? 5 : 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(s.x1, s.y1);
      g.lineTo(s.x2, s.y2);
      g.stroke();

      // Endpoints
      if (s.type === 'line') {
        g.fillStyle = dark ? '#f8fafc' : '#1e293b';
        g.beginPath(); g.arc(s.x1, s.y1, 3.5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(s.x2, s.y2, 3.5, 0, Math.PI * 2); g.fill();
      }

      // Live meter dimension pill
      if (lenM >= 0.25) {
        const mx = (s.x1 + s.x2) / 2;
        const my = (s.y1 + s.y2) / 2;
        const label = `${lenM.toFixed(1)}m`;
        g.font = 'bold 10.5px Tahoma, sans-serif';
        const tw = g.measureText(label).width + 10;
        g.fillStyle = dark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
        g.beginPath(); g.roundRect(mx - tw / 2, my - 9, tw, 18, 6); g.fill();
        g.fillStyle = s.type === 'line' ? '#d95d39' : s.type === 'door' ? '#0284c7' : '#0891b2';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, mx, my);
      }
    } else if (s.type === 'stamp') {
      g.font = 'bold 12px Tahoma, sans-serif';
      const tw = g.measureText(s.text).width + 18;
      g.fillStyle = dark ? 'rgba(217,93,57,0.28)' : 'rgba(217,93,57,0.14)';
      g.strokeStyle = '#d95d39';
      g.lineWidth = 1.5;
      g.beginPath();
      g.roundRect(s.x - tw / 2, s.y - 12, tw, 24, 999);
      g.fill(); g.stroke();
      g.fillStyle = dark ? '#ffffff' : '#111827';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(s.text, s.x, s.y);
    }
  }

  function render(forExport = false) {
    drawBase(ctx, forExport);
    for (const s of strokes) drawStroke(ctx, s, forExport);
    if (current) drawStroke(ctx, current, forExport);
    updateStats();
  }

  function updateStats() {
    const el = document.getElementById('sketchStats');
    if (!el) return;
    const wCount = strokes.filter(s => s.type === 'line').length;
    const dCount = strokes.filter(s => s.type === 'door').length;
    const sCount = strokes.filter(s => s.type === 'stamp').length;
    el.textContent = `${wCount} دیوار • ${dCount} درب • ${sCount} فضا (هر خانه = ${gridMeters} متر)`;
  }

  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    const p = getPos(e);
    if (tool === 'stamp' && activeStamp) {
      strokes.push({ type: 'stamp', text: activeStamp, x: p.x, y: p.y });
      render();
      return;
    }
    drawing = true;
    current = { type: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    render();
  });

  canvas.addEventListener('pointermove', e => {
    if (!drawing || !current) return;
    const p = getPos(e);
    // Magnetic horizontal/vertical snap for crisp walls
    if (Math.abs(p.x - current.x1) < 14) p.x = current.x1;
    if (Math.abs(p.y - current.y1) < 14) p.y = current.y1;
    current.x2 = p.x;
    current.y2 = p.y;
    render();
  });

  function finishDraw() {
    if (!drawing || !current) return;
    const lenPx = Math.hypot(current.x2 - current.x1, current.y2 - current.y1);
    if (lenPx >= 10) strokes.push(current);
    current = null;
    drawing = false;
    render();
  }
  canvas.addEventListener('pointerup', finishDraw);
  canvas.addEventListener('pointercancel', finishDraw);

  function setActiveTool(t, stampText = '') {
    tool = t;
    activeStamp = stampText;
    document.querySelectorAll('[data-sk-tool]').forEach(b => {
      b.classList.toggle('active', b.dataset.skTool === t);
    });
    document.querySelectorAll('[data-sk-stamp]').forEach(b => {
      b.classList.toggle('active', t === 'stamp' && b.dataset.skStamp === stampText);
    });
  }

  document.querySelectorAll('[data-sk-tool]').forEach(b => {
    b.onclick = () => setActiveTool(b.dataset.skTool);
  });
  document.querySelectorAll('[data-sk-stamp]').forEach(b => {
    b.onclick = () => setActiveTool('stamp', b.dataset.skStamp);
  });

  const selScale = document.getElementById('sketchScale');
  if (selScale) {
    selScale.onchange = () => {
      gridMeters = parseFloat(selScale.value) || 0.5;
      render();
    };
  }

  const btnUndo = document.getElementById('btnSketchUndo');
  if (btnUndo) btnUndo.onclick = () => { strokes.pop(); render(); };

  const btnClear = document.getElementById('btnSketchClear');
  if (btnClear) btnClear.onclick = () => { strokes = []; render(); };

  const btnSavePng = document.getElementById('btnSketchPng');
  if (btnSavePng) {
    btnSavePng.onclick = () => {
      render(true);
      const a = document.createElement('a');
      a.download = 'my-floor-sketch.png';
      a.href = canvas.toDataURL('image/png');
      a.click();
      render(false);
      onToast?.('عکس اسکچ ذخیره شد');
    };
  }

  // Convert Sketch -> Full Editable 2D/3D Plan!
  const btnBuild = document.getElementById('btnSketchBuild');
  if (btnBuild) {
    btnBuild.onclick = () => {
      const wallStrokes = strokes.filter(s => s.type === 'line');
      if (wallStrokes.length === 0 && strokes.length === 0) {
        onToast?.('ابتدا حداقل چند دیوار روی صفحه بکشید');
        return;
      }

      const ppm = pxPerMeter();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const includePt = (x, y) => {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      };
      for (const s of strokes) {
        if (s.type === 'stamp') includePt(s.x, s.y);
        else { includePt(s.x1, s.y1); includePt(s.x2, s.y2); }
      }
      if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 240; maxY = 240; }

      const toM = (px, origin) => +((px - origin) / ppm).toFixed(2);
      const roomW = Math.max(4, +((maxX - minX) / ppm).toFixed(2));
      const roomH = Math.max(4, +((maxY - minY) / ppm).toFixed(2));
      const ch = 2.95;

      const walls = [];
      const items = [];
      let wIdx = 1, dIdx = 1, winIdx = 1, stIdx = 1;

      for (const s of strokes) {
        if (s.type === 'line') {
          const x1 = toM(s.x1, minX), y1 = toM(s.y1, minY);
          const x2 = toM(s.x2, minX), y2 = toM(s.y2, minY);
          if (Math.hypot(x2 - x1, y2 - y1) < 0.25) continue;
          walls.push({
            id: `w-sk-${wIdx}`,
            name: `دیوار ${wIdx}`,
            x1, y1, x2, y2,
            thickness: 0.18,
            height: ch,
            color: '#f3f1ec'
          });
          wIdx++;
        } else if (s.type === 'door') {
          const x1 = toM(s.x1, minX), y1 = toM(s.y1, minY);
          const x2 = toM(s.x2, minX), y2 = toM(s.y2, minY);
          const len = Math.max(0.75, Math.min(1.4, +Math.hypot(x2 - x1, y2 - y1).toFixed(2)));
          const angle = Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
          items.push({
            id: `door-sk-${dIdx}`,
            type: 'door',
            name: `درب ${dIdx}`,
            x: +((x1 + x2) / 2).toFixed(2),
            y: +((y1 + y2) / 2).toFixed(2),
            w: len,
            h: len,
            angle,
            color: '#cbd5e1',
            stroke: '#64748b',
            visible: true,
            locked: false,
            z: 4
          });
          dIdx++;
        } else if (s.type === 'window') {
          const x1 = toM(s.x1, minX), y1 = toM(s.y1, minY);
          const x2 = toM(s.x2, minX), y2 = toM(s.y2, minY);
          const len = Math.max(0.8, +Math.hypot(x2 - x1, y2 - y1).toFixed(2));
          const horiz = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
          items.push({
            id: `win-sk-${winIdx}`,
            type: 'window',
            name: `پنجره ${winIdx}`,
            x: +((x1 + x2) / 2).toFixed(2),
            y: +((y1 + y2) / 2).toFixed(2),
            w: horiz ? len : 0.18,
            h: horiz ? 0.18 : len,
            angle: horiz ? 90 : 0,
            color: '#38bdf8',
            stroke: '#0284c7',
            visible: true,
            locked: false,
            z: 4
          });
          winIdx++;
        }
      }

      // If user only placed stamps without walls, give them a clean outer boundary
      if (walls.length === 0) {
        walls.push(
          { id: 'w-top',   name: 'دیوار بالا',  x1: 0, y1: 0,     x2: roomW, y2: 0,     thickness: 0.18, height: ch, color: '#f3f1ec' },
          { id: 'w-right', name: 'دیوار راست',  x1: roomW, y1: 0, x2: roomW, y2: roomH, thickness: 0.18, height: ch, color: '#f3f1ec' },
          { id: 'w-bot',   name: 'دیوار پایین', x1: 0, y1: roomH, x2: roomW, y2: roomH, thickness: 0.18, height: ch, color: '#f3f1ec' },
          { id: 'w-left',  name: 'دیوار چپ',    x1: 0, y1: 0,     x2: 0,     y2: roomH, thickness: 0.18, height: ch, color: '#f3f1ec' }
        );
      }

      const autoFurn = document.getElementById('sketchAutoFurn')?.checked ?? true;
      for (const s of strokes.filter(st => st.type === 'stamp')) {
        const mx = toM(s.x, minX);
        const my = toM(s.y, minY);
        const label = s.text;

        if (label === 'درب ورودی') {
          items.push({
            id: 'entry-door',
            type: 'glass-door',
            name: 'درب ورودی آپارتمان',
            x: mx, y: my, w: 1.05, h: 0.16, angle: 0,
            color: '#374151', stroke: '#111827', visible: true, locked: false, z: 4
          });
          continue;
        }

        // Zone label
        const zoneType = (label === 'آشپزخانه' || label === 'مطبخ') ? 'zone-kitchen'
          : label === 'تراس' ? 'zone-terrace' : 'zone-room';
        const zoneColor = label === 'آشپزخانه' ? '#f3ede3'
          : label === 'تراس' ? '#e6e2d8'
          : (label.includes('حمام') || label === 'دستشویی') ? '#e2ecf0'
          : '#eef2f5';
        const zw = label === 'پذیرایی' ? 3.8 : label === 'آشپزخانه' ? 2.8 : (label.includes('حمام') || label === 'دستشویی') ? 1.8 : 2.6;
        const zh = label === 'پذیرایی' ? 4.4 : label === 'آشپزخانه' ? 3.0 : (label.includes('حمام') || label === 'دستشویی') ? 1.8 : 2.8;
        items.push({
          id: `zone-sk-${stIdx}`,
          type: zoneType,
          name: label,
          x: mx, y: my, w: zw, h: zh, angle: 0,
          color: zoneColor, stroke: '#94a3b8', visible: true, locked: true, z: -2
        });

        if (autoFurn) {
          if (label === 'پذیرایی') {
            items.push(
              { id: `rug-sk-${stIdx}`, type: 'rug', name: 'فرش نشیمن', x: mx, y: my, w: 2.5, h: 3.5, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-sage', visible: true, locked: false, z: 0 },
              { id: `sofa-sk-${stIdx}`, type: 'sofa', name: 'کاناپه سه‌نفره', x: +(mx - 1.35).toFixed(2), y: my, w: 0.92, h: 2.25, angle: 0, color: '#f4f0e6', stroke: '#8c8070', visible: true, locked: false, z: 2 },
              { id: `coffee-sk-${stIdx}`, type: 'coffee', name: 'میز وسط', x: mx, y: my, w: 1.1, h: 0.75, angle: 0, color: '#c85a32', stroke: '#7a3b1e', visible: true, locked: false, z: 3 }
            );
          } else if (label === 'آشپزخانه') {
            items.push({
              id: `island-sk-${stIdx}`, type: 'island', name: 'جزیره آشپزخانه', x: mx, y: my, w: 0.9, h: 2.2, angle: 0, color: '#b47b4e', stroke: '#7a4f2d', visible: true, locked: false, z: 2
            });
          } else if (label === 'اتاق خواب' || label === 'اتاق مستر') {
            items.push(
              { id: `rug-sk-${stIdx}`, type: 'rug', name: `فرش ${label}`, x: mx, y: my, w: 1.6, h: 2.2, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-patina', visible: true, locked: false, z: 0 },
              { id: `bed-sk-${stIdx}`, type: 'bed', name: `تخت ${label}`, x: mx, y: +(my - 0.15).toFixed(2), w: 1.6, h: 2.0, angle: 0, color: '#f3efe6', stroke: '#8c8070', visible: true, locked: false, z: 2 }
            );
          } else if (label === 'حمام مستر') {
            items.push({
              id: `gwall-sk-${stIdx}`, type: 'glass-wall', name: 'شیشه دودی حمام مستر', x: +(mx + 0.85).toFixed(2), y: my, w: 0.08, h: 1.8, angle: 0, color: '#111827', stroke: '#0f172a', visible: true, locked: false, z: 4
            });
          }
        }
        stIdx++;
      }

      const nameInput = document.getElementById('sketchProjName')?.value.trim();
      const newPlan = {
        id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        name: nameInput || 'نقشه اسکچ جدید',
        updatedAt: new Date().toISOString(),
        room: { w: roomW, h: roomH, ceilingH: ch },
        snap: true,
        showDims: true,
        walls,
        items
      };

      onComplete(newPlan);
    };
  }

  return {
    open() {
      setActiveTool('line');
      render();
    }
  };
}
