// Main App Controller — Connects 2D Editor, 3D Viewer, Cloud/Local Profiles, Sharing & Real AI Render

import { createDefaultPlan, createBlankPlan, ensureEditableWalls, TEMPLATES, DEFAULT_REFS, RUG_CATALOG, REAL_GALLERY } from './state.js';
import { Editor2D } from './editor2d.js';
import { Viewer3D } from './viewer3d.js';
import { CloudService } from './cloud.js';
import { getAISettings, saveAISettings, generateRealRender, buildArchitecturalPrompt, MANAGED_RENDER_PROXY_URL } from './ai-render.js';
import { initOnboarding } from './onboarding.js';
import { initSketchpad } from './sketchpad.js';
import { downloadDXF, parseDXFToPlan } from './cad-dxf.js';
import { GUIDE_CATEGORIES, getTipForSelection, auditPlan } from './design-guide.js';

const cloud = new CloudService();
let projects = [];
let plan = createDefaultPlan();
let history = [JSON.stringify(plan)];
let historyIdx = 0;

let viewMode = '2d'; // '2d' | '3d'
let activeTab = 'furn';
let activeAssetCat = 'living';
let authMode = 'login'; // 'login' | 'signup'
let refGallery = [...DEFAULT_REFS];
let selectedRefs = new Set(['ref-base-room', 'ref-1', 'ref-2', 'ref-6']);
let currentSnapUrl = '';

const toastEl = document.getElementById('toast');
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// === INIT 2D & 3D ===
const canvas2D = document.getElementById('planCanvas');
const container3D = document.getElementById('viewer3dContainer');

const editor2D = new Editor2D(canvas2D, {
  getState: () => plan,
  onSelect: sel => { syncUI(); },
  onChange: () => { syncRugStats(); syncEditorPanel(); scheduleMini3DPreview(true); },
  onCommit: () => { commitChange(); scheduleMini3DPreview(true); },
  onZoomChange: z => { const zl = document.getElementById('zoomLabel'); if (zl) zl.textContent = `${Math.round(z * 100)}%`; },
  onToast: showToast,
  onOpen3DFromPin: pose => { open3DAtPin(pose); },
  onCameraPinMove: () => { scheduleMini3DPreview(false); }
});

const viewer3D = new Viewer3D(container3D, {
  onSelectItem: id => {
    editor2D.setSelected(id ? { kind: 'item', id } : null);
    syncUI();
  },
  onDoorToggle: (name, isOpen) => {
    showToast(`${name} ${isOpen ? 'باز شد' : 'بسته شد'}`);
  },
  onCameraMove: pose => {
    renderMiniMap3D(pose);
  }
});

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await cloud.saveProject(plan);
    if (cloud.lastSyncError) {
      showToast('⚠️ خطای همگام‌سازی ابری — دسترسی جدول Supabase را بررسی کنید');
    }
  }, 650);
}

function commitChange() {
  const snap = JSON.stringify(plan);
  if (snap !== history[historyIdx]) {
    history = history.slice(0, historyIdx + 1);
    history.push(snap);
    if (history.length > 40) history.shift();
    historyIdx = history.length - 1;
  }
  updateUndoBtns();
  scheduleSave();
  if (viewMode === '3d') viewer3D.rebuild(plan);
}

function updateUndoBtns() {
  document.getElementById('btnUndo').disabled = historyIdx <= 0;
  document.getElementById('btnRedo').disabled = historyIdx >= history.length - 1;
}

function loadPlanIntoWorkspace(newPlan) {
  plan = ensureEditableWalls(newPlan);
  history = [JSON.stringify(plan)];
  historyIdx = 0;
  editor2D.setSelected(plan.items[0] ? { kind: 'item', id: plan.items.find(i => i.type === 'rug')?.id || plan.items[0].id } : null);
  syncUI();
  editor2D.fitView();
  if (viewMode === '3d') {
    viewer3D.rebuild(plan);
    viewer3D.setCameraPreset('orbit', plan);
  } else {
    scheduleMini3DPreview(true);
  }
}

// === VIEW MODE SWITCHER (2D / 3D / Real AI) ===
async function setViewMode(m) {
  viewMode = m;
  document.getElementById('mode2D').classList.toggle('active', m === '2d');
  document.getElementById('mode3D').classList.toggle('active', m === '3d');
  document.getElementById('sideDock2D').style.display = m === '2d' ? 'flex' : 'none';
  document.getElementById('sideDock3D').style.display = m === '3d' ? 'flex' : 'none';
  const vDock = document.getElementById('viewDock3D');
  if (vDock) vDock.style.display = m === '3d' ? 'flex' : 'none';
  const mm3d = document.getElementById('miniMap3D');
  if (mm3d) mm3d.style.display = m === '3d' ? 'flex' : 'none';
  const mini3d = document.getElementById('mini3DPreview');
  if (mini3d) mini3d.style.display = m === '2d' ? 'flex' : 'none';
  const jumpPinBtn = document.getElementById('btnJump3DFromPin');
  if (jumpPinBtn) jumpPinBtn.style.display = m === '2d' ? 'inline-flex' : 'none';
  container3D.classList.toggle('active', m === '3d');
  canvas2D.style.display = m === '2d' ? 'block' : 'none';

  if (m === '3d') {
    showToast('در حال بارگذاری نمای سه‌بعدی...');
    const ok = await viewer3D.init();
    if (!ok) {
      showToast('خطا در بارگذاری موتور 3D — اینترنت را چک کنید');
      return;
    }
    viewer3D.setActive(true);
    viewer3D.setDark(document.body.classList.contains('dark'));
    viewer3D.resize();
    viewer3D.rebuild(plan);
    viewer3D.setSelectedId(editor2D.selected?.kind === 'item' ? editor2D.selected.id : null);
    viewer3D.setCameraPreset(plan.spaceType === 'garden' ? 'orbit' : 'eye-dining', plan);
    syncEditorPanel();
  } else {
    const lastPose = viewer3D.getCameraPose();
    if (lastPose) editor2D.setCameraPin(lastPose);
    viewer3D.setActive(false);
    setWalkUI(false);
    editor2D.resize();
    syncEditorPanel();
    scheduleMini3DPreview(true);
  }
}

async function open3DAtPin(pose) {
  const target = pose || editor2D.cameraPin;
  if (viewMode !== '3d') await setViewMode('3d');
  setWalkUI(true, target);
  showToast('دید اول‌شخص از موقعیت دوربین فعال شد');
}

let walkHintTimer = null;
function setWalkUI(on, customPose = null) {
  viewer3D.setWalkMode(on, plan, customPose);
  document.body.classList.toggle('walk-active', on);
  document.getElementById('btnWalkMode').classList.toggle('active', on);
  if (on) document.querySelectorAll('[data-cam]').forEach(b => b.classList.remove('active'));
  document.getElementById('walkPad').classList.toggle('active', on);
  const wh = document.getElementById('walkHint');
  clearTimeout(walkHintTimer);
  if (wh) {
    wh.classList.toggle('active', on);
    if (on) {
      walkHintTimer = setTimeout(() => wh.classList.remove('active'), 4000);
    }
  }
}

document.getElementById('mode2D').onclick = () => setViewMode('2d');
document.getElementById('mode3D').onclick = () => setViewMode('3d');
document.getElementById('modeReal').onclick = () => openRealStudio();
document.getElementById('btnSnapToReal').onclick = () => openRealStudio();

// 3D Walk Mode & Camera Presets
document.getElementById('btnWalkMode').onclick = () => setWalkUI(!viewer3D.walkMode);
document.getElementById('btnWalkExit').onclick = () => setWalkUI(false);
document.querySelectorAll('[data-walk]').forEach(btn => {
  const dir = btn.dataset.walk;
  btn.addEventListener('pointerdown', e => { e.preventDefault(); viewer3D.setWalkInput(dir, true); });
  const stop = () => viewer3D.setWalkInput(dir, false);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
});

document.querySelectorAll('[data-cam]').forEach(btn => {
  btn.onclick = () => {
    setWalkUI(false);
    document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('active', b === btn));
    viewer3D.setCameraPreset(btn.dataset.cam, plan);
  };
});
const btnShare3D = document.getElementById('btnShare3D');
if (btnShare3D) btnShare3D.onclick = () => document.getElementById('btnShare').click();
const btnToggleWallCut = document.getElementById('btnToggleWallCut');
if (btnToggleWallCut) {
  btnToggleWallCut.onclick = e => {
    const next = viewer3D.wallCutMode === 'half' ? 'full' : 'half';
    viewer3D.setWallCutMode(next, plan);
    e.currentTarget.classList.toggle('active', next === 'half');
    showToast(next === 'half' ? 'برش معماری دیوارها (دید کامل داخل اتاق‌ها)' : 'نمایش دیوارها با ارتفاع کامل');
  };
}
document.getElementById('btnToggleCeiling').onclick = e => {
  if (plan.spaceType === 'garden' && plan.groundImage) {
    plan.showSatelliteIn3D = !plan.showSatelliteIn3D;
    viewer3D.rebuild(plan);
    e.currentTarget.classList.toggle('active', plan.showSatelliteIn3D);
    showToast(plan.showSatelliteIn3D ? '🛰️ نمایش عکس هوایی زیر زمین ۳بعدی' : '🌿 نمایش زمین چمن/سنگفرش شارپ ۳بعدی');
    return;
  }
  const next = !viewer3D.showCeiling;
  viewer3D.setCeilingVisible(next, plan);
  e.currentTarget.classList.toggle('active', next);
  showToast(next ? 'سقف روشن شد 💡' : 'سقف خاموش شد');
};

// === 2D TOOLS ===
function setTool2D(t) {
  const next = (t !== 'select' && editor2D.tool === t) ? 'select' : t;
  editor2D.setTool(next);
  document.getElementById('btnSelectTool').classList.toggle('active', next === 'select');
  document.getElementById('btnWallTool').classList.toggle('active', next === 'wall');
  document.getElementById('btnMeasure').classList.toggle('accent-active', next === 'measure');
  if (next === 'wall') {
    showToast('برای رسم دیوار، از نقطه شروع تا پایان بکشید 🧱');
    if (window.innerWidth <= 880) document.getElementById('sidebar').classList.remove('open');
  } else if (next === 'measure') {
    showToast('بین دو نقطه بکشید تا فاصله اندازه گرفته بشه 📏');
  }
}
document.getElementById('btnSelectTool').onclick = () => setTool2D('select');
document.getElementById('btnWallTool').onclick = () => setTool2D('wall');
document.getElementById('btnWallToolPanel').onclick = () => { if (viewMode !== '2d') setViewMode('2d'); setTool2D('wall'); };
document.getElementById('btnMeasure').onclick = () => setTool2D('measure');

// View options popover (keeps secondary controls tucked away cleanly)
const viewPop = document.getElementById('viewPopover');
document.getElementById('btnViewOpts').onclick = e => {
  e.stopPropagation();
  viewPop.classList.toggle('open');
};
document.addEventListener('click', e => {
  if (!viewPop.contains(e.target) && e.target.id !== 'btnViewOpts') viewPop.classList.remove('open');
});
document.getElementById('btnZoomFitPop').onclick = () => { editor2D.fitView(); viewPop.classList.remove('open'); };
document.getElementById('chkSnap').onchange = e => { plan.snap = e.target.checked; commitChange(); };
document.getElementById('chkDims').onchange = e => { plan.showDims = e.target.checked; commitChange(); editor2D.draw(); };

// Undo / Redo
document.getElementById('btnUndo').onclick = () => {
  if (historyIdx > 0) {
    historyIdx--;
    plan = JSON.parse(history[historyIdx]);
    syncUI(); editor2D.draw();
    if (viewMode === '3d') viewer3D.rebuild(plan);
  }
};
document.getElementById('btnRedo').onclick = () => {
  if (historyIdx < history.length - 1) {
    historyIdx++;
    plan = JSON.parse(history[historyIdx]);
    syncUI(); editor2D.draw();
    if (viewMode === '3d') viewer3D.rebuild(plan);
  }
};

// Theme (1-Click Light / Dark Mode synced across 2D, 3D, Mini-Map & saved in localStorage!)
function applyTheme(isDark, persist = true) {
  document.body.classList.toggle('dark', isDark);
  if (persist) {
    try { localStorage.setItem('hs_theme', isDark ? 'dark' : 'light'); } catch {}
  }
  const iconName = isDark ? 'sun' : 'moon';
  const popIcon = document.getElementById('themeIcon');
  if (popIcon) popIcon.innerHTML = `<i data-lucide="${iconName}" class="ico-xs"></i>`;
  const quickBtn = document.getElementById('btnThemeQuick');
  if (quickBtn) quickBtn.innerHTML = `<i data-lucide="${iconName}" class="ico-xs"></i>`;
  if (window.lucide) window.lucide.createIcons();
  editor2D.draw();
  viewer3D.setDark(isDark);
  if (viewMode === '3d') renderMiniMap3D();
}
document.getElementById('btnTheme').onclick = () => applyTheme(!document.body.classList.contains('dark'));
document.getElementById('btnThemeQuick')?.addEventListener('click', () => applyTheme(!document.body.classList.contains('dark')));

// === TABS & MOBILE BOTTOM SHEET ===
const sidebar = document.getElementById('sidebar');
const TAB_TITLES = { furn: 'وسایل و دکور', arch: 'ساختار و معماری', edit: 'ویرایش انتخاب‌شده' };
function openAssetCat(cat) {
  activeAssetCat = cat || 'living';
  document.querySelectorAll('[data-acat]').forEach(b => b.classList.toggle('active', b.dataset.acat === activeAssetCat));
  document.querySelectorAll('[data-acat-panel]').forEach(p => {
    p.style.display = p.dataset.acatPanel === activeAssetCat ? 'flex' : 'none';
  });
  updateContextGuidePill();
}
document.querySelectorAll('[data-acat]').forEach(b => {
  b.onclick = () => {
    openAssetCat(b.dataset.acat);
    b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };
});
const catStrip = document.getElementById('assetCatPills');
if (catStrip) {
  document.getElementById('catScrollRight')?.addEventListener('click', () => {
    catStrip.scrollBy({ left: 130, behavior: 'smooth' });
  });
  document.getElementById('catScrollLeft')?.addEventListener('click', () => {
    catStrip.scrollBy({ left: -130, behavior: 'smooth' });
  });
  catStrip.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      catStrip.scrollLeft -= e.deltaY;
    }
  }, { passive: false });
}

function openTab(tabName, openSheetOnMobile = true) {
  if (tabName === 'rug') { tabName = 'furn'; openAssetCat('rug'); }
  activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.wbar-btn').forEach(b => b.classList.toggle('active', b.dataset.mtab === tabName));
  document.querySelectorAll('.tab-panel').forEach(p => p.style.display = p.id === 'tab-' + tabName ? 'flex' : 'none');
  document.getElementById('mobileSheetTitle').textContent = TAB_TITLES[tabName] || 'تنظیمات';
  if (openSheetOnMobile && window.innerWidth <= 880) sidebar.classList.add('open');
  updateContextGuidePill();
}
document.querySelectorAll('.tab-btn').forEach(b => b.onclick = () => openTab(b.dataset.tab, false));
document.querySelectorAll('.wbar-btn').forEach(b => b.onclick = () => {
  if (sidebar.classList.contains('open') && activeTab === b.dataset.mtab) {
    sidebar.classList.remove('open');
    b.classList.remove('active');
  } else {
    openTab(b.dataset.mtab, true);
  }
});
document.getElementById('btnCloseSheet').onclick = () => {
  sidebar.classList.remove('open');
  document.querySelectorAll('.wbar-btn').forEach(b => b.classList.remove('active'));
};

// === UI SYNC ===
function getMainRug() {
  return plan.items.find(i => i.id === 'rug-main') || plan.items.find(i => i.type === 'rug');
}

function syncRugStats() {
  const rug = getMainRug();
  if (!rug) return;
  document.getElementById('chkRugVisible').checked = rug.visible !== false;
  document.getElementById('inRugW').value = rug.w;
  document.getElementById('inRugH').value = rug.h;
  const effW = Math.abs(rug.angle % 180) === 90 ? rug.h : rug.w;
  const effH = Math.abs(rug.angle % 180) === 90 ? rug.w : rug.h;
  document.getElementById('stArea').textContent = `${(effW * effH).toFixed(2)} m²`;
  document.getElementById('stWidthPct').textContent = `${Math.round((effW / plan.room.w) * 100)}%`;
  document.getElementById('stLeft').textContent = `${Math.round((rug.x - effW / 2) * 100)} cm`;
  document.getElementById('stRight').textContent = `${Math.round((plan.room.w - (rug.x + effW / 2)) * 100)} cm`;
  document.getElementById('stBottom').textContent = `${Math.round((plan.room.h - (rug.y + effH / 2)) * 100)} cm`;

  let adv = '';
  if (effW < 2.2) adv = '⚠️ عرض فرش کمه؛ پایه‌های مبل‌ها روی فرش قرار نمی‌گیرن.';
  else if (effW <= 2.75 && effH >= 3.2) adv = '✅ تعادل طلایی: پایه‌های جلوی مبل‌ها روی فرش میان و حاشیه سرامیک دلباز می‌مونه.';
  else if (effW <= 3.3) adv = '✨ پوشش گرم‌تر و پرتر: مبل‌ها تا نیمه روی فرش میرن.';
  else adv = '⚠️ فرش خیلی به لبه‌های پنجره و جزیره چسبیده؛ ۹۰ درجه بچرخونیدش.';
  document.getElementById('rugAdvice').textContent = adv;

  document.querySelectorAll('[data-rug-preset]').forEach(btn => {
    const [pw, ph] = btn.dataset.rugPreset.split(',').map(Number);
    const m = (Math.abs(rug.w - pw) < 0.05 && Math.abs(rug.h - ph) < 0.05) || (Math.abs(rug.w - ph) < 0.05 && Math.abs(rug.h - pw) < 0.05);
    btn.classList.toggle('active', m);
  });
  document.querySelectorAll('#rugThemeSwatches .color-dot').forEach(d => {
    d.classList.toggle('active', d.dataset.rugStyle === (rug.rugStyle || 'vintage-sage'));
  });
}

function syncEditorPanel() {
  const sel = editor2D.selected;
  const bar = document.getElementById('selectedBar');
  const itemC = document.getElementById('edItemControls');
  const wallC = document.getElementById('edWallControls');
  const emptyH = document.getElementById('edEmptyHint');
  const lockBtn = document.getElementById('edLockBtn');
  const tipEl = document.getElementById('edContextTip');

  itemC.style.display = 'none';
  wallC.style.display = 'none';
  lockBtn.style.display = 'none';
  if (tipEl) tipEl.style.display = 'none';

  if (!sel) {
    document.body.classList.remove('has-selection');
    bar.classList.add('hidden');
    emptyH.style.display = 'block';
    document.getElementById('edTitle').textContent = 'یک وسیله یا دیوار انتخاب کنید';
    return;
  }
  document.body.classList.add('has-selection');

  emptyH.style.display = 'none';
  const tipText = getTipForSelection(sel, plan);
  if (tipEl && tipText) {
    tipEl.textContent = tipText;
    tipEl.style.display = 'block';
  }
  const wMinus = document.getElementById('qWallMinus');
  const wPlus = document.getElementById('qWallPlus');
  const qLock = document.getElementById('qLock');
  const qRot15 = document.getElementById('qRot15');

  if (sel.kind === 'wall') {
    const wl = (plan.walls || []).find(w => w.id === sel.id);
    if (!wl) return;
    document.querySelectorAll('.nudge3d').forEach(b => b.style.display = 'none');
    const qNextLayer = document.getElementById('qNextLayer');
    if (qNextLayer) qNextLayer.style.display = 'none';
    const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
    bar.classList.remove('hidden');
    wMinus.style.display = 'inline-flex';
    wPlus.style.display = 'inline-flex';
    qLock.style.display = 'none';
    qRot15.style.display = 'none';
    document.getElementById('selBarName').textContent = `🧱 ${wl.name || 'دیوار'} (${len.toFixed(2)}m)`;
    wallC.style.display = 'flex';
    document.getElementById('edTitle').textContent = wl.name || 'ویرایش دیوار';
    document.getElementById('edWallLen').value = len.toFixed(2);
    document.getElementById('edWallThick').value = (wl.thickness || 0.16).toFixed(2);
    document.getElementById('edWallH').value = (wl.height || plan.room.ceilingH || 2.95).toFixed(2);
    return;
  }

  wMinus.style.display = 'none';
  wPlus.style.display = 'none';
  qLock.style.display = 'inline-flex';
  qRot15.style.display = 'inline-flex';

  const it = plan.items.find(i => i.id === sel.id);
  if (!it) return;
  document.querySelectorAll('.nudge3d').forEach(b => b.style.display = (viewMode === '3d' && !it.locked) ? 'inline-flex' : 'none');
  if (viewMode === '3d') viewer3D.setSelectedId(it.id);
  const qNextLayer = document.getElementById('qNextLayer');
  const qLayerLabel = document.getElementById('qLayerLabel');
  if (qNextLayer) {
    const hits = editor2D.overlapHits || [];
    if (viewMode === '2d' && hits.length > 1) {
      const idx = Math.max(0, hits.findIndex(h => h.id === it.id));
      qNextLayer.style.display = 'inline-flex';
      if (qLayerLabel) qLayerLabel.textContent = `لایه زیرین (${idx + 1}/${hits.length})`;
    } else {
      qNextLayer.style.display = 'none';
    }
  }
  bar.classList.remove('hidden');
  document.getElementById('selBarName').textContent = `${it.locked ? '🔒 ' : ''}${it.name} (${it.w.toFixed(2)}×${it.h.toFixed(2)}m)`;
  document.getElementById('qLock').textContent = it.locked ? '🔒 باز کن' : '🔓 قفل';
  lockBtn.style.display = 'inline-flex';
  lockBtn.textContent = it.locked ? '🔒 قفل' : '🔓 آزاد';
  itemC.style.display = 'flex';
  document.getElementById('edTitle').textContent = it.name;
  document.getElementById('edName').value = it.name;
  document.getElementById('edW').value = it.w;
  document.getElementById('edH').value = it.h;
  document.getElementById('edAngle').value = it.angle || 0;
  document.getElementById('edAngleVal').textContent = `${it.angle || 0}°`;
  document.getElementById('edX').value = it.x.toFixed(2);
  document.getElementById('edY').value = it.y.toFixed(2);
}

function syncItemList() {
  const list = document.getElementById('itemList');
  const walls = plan.walls || [];
  document.getElementById('itemCount').textContent = plan.items.length + walls.length;
  list.innerHTML = '';

  for (const wl of walls) {
    const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
    const row = document.createElement('div');
    row.className = 'item-row' + (editor2D.selected?.kind === 'wall' && editor2D.selected.id === wl.id ? ' selected' : '');
    row.innerHTML = `<div style="display:flex;align-items:center;gap:8px;"><span class="swatch" style="background:#334155"></span><span style="font-weight:600;">🧱 ${wl.name || 'دیوار'}</span></div><span style="font-size:11px;color:var(--muted);direction:ltr;">${len.toFixed(2)}m</span>`;
    row.onclick = () => { editor2D.setSelected({ kind: 'wall', id: wl.id }); syncUI(); };
    list.appendChild(row);
  }
  for (const it of plan.items) {
    const row = document.createElement('div');
    row.className = 'item-row' + (editor2D.selected?.kind === 'item' && editor2D.selected.id === it.id ? ' selected' : '');
    row.innerHTML = `<div style="display:flex;align-items:center;gap:8px;min-width:0;"><span class="swatch" style="background:${it.color}"></span><span style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${it.locked ? '🔒 ' : ''}${it.name}</span></div><span style="font-size:11px;color:var(--muted);direction:ltr;flex-shrink:0;">${it.w.toFixed(2)}×${it.h.toFixed(2)}m</span>`;
    row.onclick = () => { editor2D.setSelected({ kind: 'item', id: it.id }); syncUI(); };
    list.appendChild(row);
  }
}

function syncUI() {
  document.getElementById('projNameText').textContent = plan.name || 'نقشه';
  document.getElementById('inRoomW').value = plan.room.w;
  document.getElementById('inRoomH').value = plan.room.h;
  document.getElementById('inCeilH').value = plan.room.ceilingH || 2.95;
  document.getElementById('chkSnap').checked = plan.snap;
  document.getElementById('chkDims').checked = plan.showDims;
  const isGarden = plan.spaceType === 'garden';
  const gBox = document.getElementById('archGardenBox');
  const iBox = document.getElementById('archInteriorBox');
  if (gBox) gBox.style.display = isGarden ? 'flex' : 'none';
  if (iBox) iBox.style.display = isGarden ? 'none' : 'flex';
  updateContextGuidePill();
  syncRugStats();
  syncEditorPanel();
  syncItemList();
  updateUndoBtns();
}

// === RUG, ITEM & WALL CONTROLS ===
document.querySelectorAll('[data-rug-preset]').forEach(btn => {
  btn.onclick = () => {
    const rug = getMainRug(); if (!rug) return;
    const [pw, ph] = btn.dataset.rugPreset.split(',').map(Number);
    const wasH = rug.w > rug.h;
    rug.w = wasH ? ph : pw; rug.h = wasH ? pw : ph; rug.visible = true;
    editor2D.setSelected({ kind: 'item', id: rug.id });
    commitChange(); syncUI(); editor2D.draw();
  };
});
document.querySelectorAll('#rugThemeSwatches .color-dot').forEach(d => {
  d.onclick = () => {
    const rug = getMainRug(); if (!rug) return;
    rug.rugStyle = d.dataset.rugStyle;
    rug.rugImage = null;
    rug.rugCrop = null;
    renderRealRugGallery();
    commitChange(); syncRugStats(); editor2D.draw();
  };
});

function renderRealRugGallery() {
  const wrap = document.getElementById('realRugGallery');
  if (!wrap) return;
  const rug = getMainRug();
  wrap.innerHTML = '';
  for (const item of RUG_CATALOG) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rug-photo-card' + (rug && rug.rugImage === item.url ? ' active' : '');
    btn.innerHTML = `<img src="${item.url}" alt="${item.label}" loading="lazy" /><span>${item.label}</span>`;
    btn.onclick = () => {
      const r = getMainRug(); if (!r) return;
      r.rugImage = item.url;
      r.rugCrop = item.crop;
      r.visible = true;
      // Auto-sync selected rug in Real AI Studio references!
      RUG_CATALOG.forEach(rc => selectedRefs.delete(rc.refId));
      selectedRefs.add(item.refId);
      renderRealRugGallery();
      commitChange(); syncRugStats(); editor2D.draw();
      showToast(`${item.label} روی نقشه اعمال شد 🧶`);
    };
    wrap.appendChild(btn);
  }
}
renderRealRugGallery();
document.getElementById('chkRugVisible').onchange = e => { const r = getMainRug(); if (r) { r.visible = e.target.checked; commitChange(); editor2D.draw(); } };
document.getElementById('btnRugSwap').onclick = () => { const r = getMainRug(); if (r) { [r.w, r.h] = [r.h, r.w]; commitChange(); syncUI(); editor2D.draw(); } };
document.getElementById('btnRugCenter').onclick = () => { const r = getMainRug(); if (r) { r.x = +(plan.room.w / 2).toFixed(2); r.y = +(plan.room.h - 2.95).toFixed(2); commitChange(); syncUI(); editor2D.draw(); } };
document.getElementById('inRugW').oninput = e => { const r = getMainRug(), v = parseFloat(e.target.value); if (r && v > 0.3) { r.w = v; commitChange(); syncRugStats(); editor2D.draw(); } };
document.getElementById('inRugH').oninput = e => { const r = getMainRug(), v = parseFloat(e.target.value); if (r && v > 0.3) { r.h = v; commitChange(); syncRugStats(); editor2D.draw(); } };
document.getElementById('btnAddSecondRug').onclick = () => addTemplate('rug-dining');

function addTemplate(key) {
  const t = TEMPLATES[key]; if (!t) return;
  const it = { ...t, id: key + '-' + Date.now(), x: t.x ?? +(plan.room.w / 2).toFixed(2), y: t.y ?? +(plan.room.h / 2).toFixed(2), angle: 0, visible: true, locked: false };
  plan.items.push(it);
  editor2D.setSelected({ kind: 'item', id: it.id });
  commitChange(); syncUI(); editor2D.draw();
  showToast(`«${it.name}» اضافه شد`);
  if (window.innerWidth <= 880) sidebar.classList.remove('open');
}
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addTemplate(b.dataset.add));

// Selected item edits
document.getElementById('edName').oninput = e => { const it = plan.items.find(i => i.id === editor2D.selected?.id); if (it) { it.name = e.target.value; commitChange(); syncItemList(); editor2D.draw(); } };
document.getElementById('edW').oninput = e => { const it = plan.items.find(i => i.id === editor2D.selected?.id), v = parseFloat(e.target.value); if (it && v >= 0.1) { it.w = v; commitChange(); syncRugStats(); editor2D.draw(); } };
document.getElementById('edH').oninput = e => { const it = plan.items.find(i => i.id === editor2D.selected?.id), v = parseFloat(e.target.value); if (it && v >= 0.1) { it.h = v; commitChange(); syncRugStats(); editor2D.draw(); } };
document.getElementById('edAngle').oninput = e => { const it = plan.items.find(i => i.id === editor2D.selected?.id); if (it) { it.angle = Number(e.target.value); document.getElementById('edAngleVal').textContent = `${it.angle}°`; commitChange(); editor2D.draw(); } };
document.getElementById('edX').oninput = e => { const it = plan.items.find(i => i.id === editor2D.selected?.id), v = parseFloat(e.target.value); if (it && !isNaN(v)) { it.x = v; commitChange(); editor2D.draw(); } };
document.getElementById('edY').oninput = e => { const it = plan.items.find(i => i.id === editor2D.selected?.id), v = parseFloat(e.target.value); if (it && !isNaN(v)) { it.y = v; commitChange(); editor2D.draw(); } };

// Selected wall edits
document.getElementById('edWallLen').oninput = e => {
  const wl = (plan.walls || []).find(w => w.id === editor2D.selected?.id);
  const newLen = parseFloat(e.target.value);
  if (!wl || isNaN(newLen) || newLen < 0.2) return;
  const ang = Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1);
  wl.x2 = +(wl.x1 + Math.cos(ang) * newLen).toFixed(2);
  wl.y2 = +(wl.y1 + Math.sin(ang) * newLen).toFixed(2);
  commitChange(); syncItemList(); editor2D.draw();
};
document.getElementById('edWallThick').oninput = e => {
  const wl = (plan.walls || []).find(w => w.id === editor2D.selected?.id), v = parseFloat(e.target.value);
  if (wl && v >= 0.06) { wl.thickness = v; commitChange(); editor2D.draw(); }
};
document.getElementById('edWallH').oninput = e => {
  const wl = (plan.walls || []).find(w => w.id === editor2D.selected?.id), v = parseFloat(e.target.value);
  if (wl && v >= 0.5) { wl.height = v; commitChange(); }
};

function deleteSelected() {
  const sel = editor2D.selected; if (!sel) return;
  if (sel.kind === 'wall') plan.walls = (plan.walls || []).filter(w => w.id !== sel.id);
  else plan.items = plan.items.filter(i => i.id !== sel.id);
  editor2D.setSelected(null);
  commitChange(); syncUI(); editor2D.draw();
}
function adjustWallLen(deltaM) {
  if (editor2D.selected?.kind !== 'wall') return;
  const wl = (plan.walls || []).find(w => w.id === editor2D.selected.id);
  if (!wl) return;
  const curLen = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
  const newLen = Math.max(0.2, +(curLen + deltaM).toFixed(2));
  const ang = Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1);
  wl.x2 = +(wl.x1 + Math.cos(ang) * newLen).toFixed(2);
  wl.y2 = +(wl.y1 + Math.sin(ang) * newLen).toFixed(2);
  commitChange(); syncUI(); editor2D.draw();
}

function nudgeSelected(dx, dy) {
  if (editor2D.selected?.kind !== 'item') return;
  const it = plan.items.find(i => i.id === editor2D.selected.id);
  if (!it || it.locked) return;
  it.x = +(it.x + dx).toFixed(2);
  it.y = +(it.y + dy).toFixed(2);
  commitChange(); syncUI(); editor2D.draw();
}
const qNextLayerBtn = document.getElementById('qNextLayer');
if (qNextLayerBtn) qNextLayerBtn.onclick = () => editor2D.cycleOverlap();
document.getElementById('qMoveL').onclick = () => nudgeSelected(-0.15, 0);
document.getElementById('qMoveR').onclick = () => nudgeSelected(0.15, 0);
document.getElementById('qMoveU').onclick = () => nudgeSelected(0, -0.15);
document.getElementById('qMoveD').onclick = () => nudgeSelected(0, 0.15);

function rotateSelected(deg) {
  if (editor2D.selected?.kind === 'wall') {
    const wl = (plan.walls || []).find(w => w.id === editor2D.selected.id);
    if (!wl) return;
    const cx = (wl.x1 + wl.x2) / 2, cy = (wl.y1 + wl.y2) / 2;
    const rad = deg * Math.PI / 180;
    const rot = (x, y) => ({
      x: +(cx + (x - cx) * Math.cos(rad) - (y - cy) * Math.sin(rad)).toFixed(2),
      y: +(cy + (x - cx) * Math.sin(rad) + (y - cy) * Math.cos(rad)).toFixed(2)
    });
    const p1 = rot(wl.x1, wl.y1), p2 = rot(wl.x2, wl.y2);
    wl.x1 = p1.x; wl.y1 = p1.y; wl.x2 = p2.x; wl.y2 = p2.y;
    commitChange(); syncUI(); editor2D.draw();
    return;
  }
  if (editor2D.selected?.kind !== 'item') return;
  const it = plan.items.find(i => i.id === editor2D.selected.id);
  if (!it || it.locked) return;
  // ALWAYS update true angle so EVERY item (including square armchairs!) rotates cleanly in BOTH 2D and 3D!
  let next = ((it.angle || 0) + deg) % 360;
  if (next > 180) next -= 360;
  if (next <= -180) next += 360;
  it.angle = next;
  commitChange(); syncUI(); editor2D.draw();
}
function toggleLock() {
  if (editor2D.selected?.kind !== 'item') return;
  const it = plan.items.find(i => i.id === editor2D.selected.id);
  if (!it) return;
  it.locked = !it.locked;
  commitChange(); syncUI(); editor2D.draw();
}
function dupSelected() {
  if (editor2D.selected?.kind === 'wall') {
    const wl = (plan.walls || []).find(w => w.id === editor2D.selected.id);
    if (!wl) return;
    const cp = { ...wl, id: 'wall-' + Date.now(), name: (wl.name || 'دیوار') + ' ۲', x1: +(wl.x1 + 0.4).toFixed(2), y1: +(wl.y1 + 0.4).toFixed(2), x2: +(wl.x2 + 0.4).toFixed(2), y2: +(wl.y2 + 0.4).toFixed(2) };
    plan.walls.push(cp);
    editor2D.setSelected({ kind: 'wall', id: cp.id });
    commitChange(); syncUI(); editor2D.draw();
    return;
  }
  if (editor2D.selected?.kind !== 'item') return;
  const it = plan.items.find(i => i.id === editor2D.selected.id);
  if (!it) return;
  const cp = { ...it, id: 'cp-' + Date.now(), name: it.name + ' ۲', x: +(it.x + 0.4).toFixed(2), y: +(it.y + 0.4).toFixed(2), locked: false };
  plan.items.push(cp);
  editor2D.setSelected({ kind: 'item', id: cp.id });
  commitChange(); syncUI(); editor2D.draw();
}

document.getElementById('qWallMinus').onclick = () => adjustWallLen(-0.1);
document.getElementById('qWallPlus').onclick = () => adjustWallLen(0.1);

document.getElementById('qEdit').onclick = () => openTab('edit', true);
document.getElementById('qRot90').onclick = () => rotateSelected(90);
document.getElementById('edRot90').onclick = () => rotateSelected(90);
document.getElementById('qRot15').onclick = () => rotateSelected(15);
document.getElementById('qLock').onclick = toggleLock;
document.getElementById('edLockBtn').onclick = toggleLock;
document.getElementById('qDup').onclick = dupSelected;
document.getElementById('edDup').onclick = dupSelected;
document.getElementById('qDel').onclick = deleteSelected;
document.getElementById('edDel').onclick = deleteSelected;
document.getElementById('edWallDel').onclick = deleteSelected;

document.getElementById('inRoomW').oninput = e => { const v = parseFloat(e.target.value); if (v >= 2) { plan.room.w = v; commitChange(); syncRugStats(); editor2D.draw(); } };
document.getElementById('inRoomH').oninput = e => { const v = parseFloat(e.target.value); if (v >= 3) { plan.room.h = v; commitChange(); syncRugStats(); editor2D.draw(); } };
document.getElementById('inCeilH').oninput = e => { const v = parseFloat(e.target.value); if (v >= 2) { plan.room.ceilingH = v; commitChange(); } };

// Layouts
document.getElementById('btnLayoutParallel').onclick = () => {
  const s1 = plan.items.find(i => i.id === 'sofa-console'), s2 = plan.items.find(i => i.id === 'sofa-2');
  const a1 = plan.items.find(i => i.id === 'arm-1'), a2 = plan.items.find(i => i.id === 'arm-2');
  if (s1) { s1.x = plan.room.w - 0.65; s1.y = plan.room.h - 2.95; s1.w = 0.92; s1.h = 2.75; s1.angle = 180; }
  if (s2) { s2.x = 1.05; s2.y = plan.room.h - 2.95; s2.w = 0.92; s2.h = 2.25; s2.angle = 0; }
  if (a1) { a1.x = 1.85; a1.y = plan.room.h - 4.95; a1.angle = -15; }
  if (a2) { a2.x = 3.35; a2.y = plan.room.h - 4.95; a2.angle = 15; }
  commitChange(); syncUI(); editor2D.draw(); showToast('چیدمان روبروی هم اعمال شد');
};
document.getElementById('btnLayoutL').onclick = () => {
  const s1 = plan.items.find(i => i.id === 'sofa-console'), s2 = plan.items.find(i => i.id === 'sofa-2');
  const a1 = plan.items.find(i => i.id === 'arm-1'), a2 = plan.items.find(i => i.id === 'arm-2');
  if (s1) { s1.x = plan.room.w - 0.65; s1.y = plan.room.h - 2.95; s1.w = 0.92; s1.h = 2.75; s1.angle = 180; }
  if (s2) { s2.x = plan.room.w / 2 + 0.1; s2.y = plan.room.h - 4.85; s2.w = 2.25; s2.h = 0.92; s2.angle = 0; }
  if (a1) { a1.x = 1.25; a1.y = plan.room.h - 3.45; a1.angle = -22; }
  if (a2) { a2.x = 1.25; a2.y = plan.room.h - 2.30; a2.angle = 18; }
  commitChange(); syncUI(); editor2D.draw(); showToast('چیدمان ال‌شکل باز اعمال شد');
};

// === MODALS HELPER ===
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeModal(b.dataset.close));
document.querySelectorAll('.modal-backdrop').forEach(m => m.onclick = e => { if (e.target === m) m.classList.remove('open'); });

// === AUTH & CLOUD MODAL ===
function renderAvatarInto(el, user) {
  if (!el) return;
  if (user && user.avatar) {
    el.innerHTML = `<img src="${user.avatar}" alt="${user.name || ''}" referrerpolicy="no-referrer" />`;
  } else if (user && user.name) {
    el.textContent = user.name.trim().charAt(0).toUpperCase();
  } else {
    el.textContent = '👤';
  }
}

function syncAuthUI() {
  const u = cloud.user;
  const firstName = u ? (u.name || '').trim().split(/\s+/)[0] : 'ورود';
  document.getElementById('authLabel').textContent = firstName || 'ورود';
  renderAvatarInto(document.getElementById('btnAuth'), u);
  renderAvatarInto(document.getElementById('profAvatar'), u);

  document.getElementById('cloudStatusBadge').textContent = cloud.mode === 'cloud'
    ? '☁️ ذخیره ابری فعال'
    : '💾 حالت ذخیره محلی';
  document.getElementById('authLoggedIn').style.display = u ? 'flex' : 'none';
  document.getElementById('authFormWrap').style.display = u ? 'none' : 'flex';
  if (u) {
    document.getElementById('profName').textContent = u.name;
    document.getElementById('profEmail').textContent = u.email;
  }
  const sbCfg = cloud.getSupabaseConfig();
  document.getElementById('inSbUrl').value = sbCfg.url;
  document.getElementById('inSbKey').value = sbCfg.anonKey;
}

document.getElementById('btnAuth').onclick = () => { syncAuthUI(); openModal('modalAuth'); };
document.getElementById('btnToggleSbSetup').onclick = () => {
  const box = document.getElementById('sbSetupBox');
  box.style.display = box.style.display === 'none' ? 'flex' : 'none';
};
document.getElementById('btnSaveSb').onclick = async () => {
  cloud.saveSupabaseConfig(document.getElementById('inSbUrl').value, document.getElementById('inSbKey').value);
  await cloud.init();
  syncAuthUI();
  showToast(cloud.mode === 'cloud' ? 'اتصال به Supabase برقرار شد ☁️' : 'تنظیمات ذخیره شد');
};

document.getElementById('authTabLogin').onclick = () => {
  authMode = 'login';
  document.getElementById('authTabLogin').classList.add('active');
  document.getElementById('authTabSignup').classList.remove('active');
  document.getElementById('authNameField').style.display = 'none';
  document.getElementById('btnAuthSubmit').textContent = 'ورود به پروفایل';
};
document.getElementById('authTabSignup').onclick = () => {
  authMode = 'signup';
  document.getElementById('authTabSignup').classList.add('active');
  document.getElementById('authTabLogin').classList.remove('active');
  document.getElementById('authNameField').style.display = 'flex';
  document.getElementById('btnAuthSubmit').textContent = 'ساخت پروفایل جدید';
};
document.getElementById('btnGoogleAuth').onclick = async () => {
  const msg = document.getElementById('authMsg');
  msg.textContent = '';
  try {
    await cloud.signInWithGoogle();
  } catch (err) {
    msg.textContent = err.message;
  }
};

document.getElementById('btnAuthSubmit').onclick = async () => {
  const msg = document.getElementById('authMsg');
  msg.textContent = '';
  try {
    const email = document.getElementById('authEmail').value;
    const pass = document.getElementById('authPass').value;
    const name = document.getElementById('authName').value;
    if (authMode === 'signup') await cloud.signUp(email, pass, name);
    else await cloud.signIn(email, pass);
    projects = await cloud.listProjects();
    loadPlanIntoWorkspace(projects[0]);
    syncAuthUI();
    closeModal('modalAuth');
    showToast(`خوش اومدید ${cloud.user?.name || ''} ✅`);
  } catch (err) {
    msg.textContent = err.message || 'خطا در ورود';
  }
};
document.getElementById('btnSignOut').onclick = async () => {
  await cloud.signOut();
  projects = await cloud.listProjects();
  loadPlanIntoWorkspace(projects[0]);
  syncAuthUI();
  showToast('از حساب خارج شدید');
};

// === MULTI-PROJECT MANAGER (Visual Floor-Plan Thumbnail Cards + Whole-Card Click!) ===
function drawProjectThumb(cv, p) {
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const dark = document.body.classList.contains('dark');
  const isGarden = p.spaceType === 'garden' || Boolean(p.groundImage);

  g.clearRect(0, 0, W, H);
  g.fillStyle = isGarden ? (dark ? '#1c2b20' : '#dfebd5') : (dark ? '#252528' : '#f5f4f0');
  g.fillRect(0, 0, W, H);

  // Subtle architectural grid
  g.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
  g.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 18) { g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, H); g.stroke(); }
  for (let gy = 0; gy < H; gy += 18) { g.beginPath(); g.moveTo(0, gy); g.lineTo(W, gy); g.stroke(); }

  const rw = p.room?.w || 5, rh = p.room?.h || 10;
  let minX = 0, minY = 0, maxX = rw, maxY = rh;
  for (const w of (p.walls || [])) {
    minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
  }
  const pad = 16;
  const sc = Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxY - minY));
  const ox = (W - (maxX - minX) * sc) / 2 - minX * sc;
  const oy = (H - (maxY - minY) * sc) / 2 - minY * sc;

  // Main floor + room zones
  g.fillStyle = isGarden ? (dark ? 'rgba(65,120,75,0.38)' : 'rgba(130,185,120,0.35)') : (dark ? 'rgba(255,255,255,0.08)' : '#ffffff');
  g.fillRect(ox, oy, rw * sc, rh * sc);
  for (const it of (p.items || [])) {
    if (it.visible === false || !it.type.startsWith('zone-')) continue;
    g.fillStyle = dark ? 'rgba(255,255,255,0.07)' : 'rgba(220,212,198,0.48)';
    g.fillRect(ox + (it.x - it.w / 2) * sc, oy + (it.y - it.h / 2) * sc, it.w * sc, it.h * sc);
  }

  // Rugs & Key Furniture silhouettes
  for (const it of (p.items || [])) {
    if (it.visible === false || it.type.startsWith('zone-') || it.type === 'label') continue;
    const x = ox + (it.x - it.w / 2) * sc, y = oy + (it.y - it.h / 2) * sc;
    const iw = Math.max(2, it.w * sc), ih = Math.max(2, it.h * sc);
    if (it.type === 'rug') {
      g.fillStyle = dark ? 'rgba(217,119,87,0.32)' : 'rgba(217,93,57,0.22)';
      g.fillRect(x, y, iw, ih);
    } else if (it.type === 'pool') {
      g.fillStyle = '#38bdf8'; g.fillRect(x, y, iw, ih);
    } else if (it.type === 'tree') {
      g.fillStyle = '#2f6f44'; g.beginPath(); g.arc(ox + it.x * sc, oy + it.y * sc, Math.max(2.5, iw / 2), 0, Math.PI * 2); g.fill();
    } else if (!it.type.startsWith('window') && it.type !== 'door') {
      g.fillStyle = dark ? 'rgba(235,228,215,0.42)' : 'rgba(140,120,96,0.45)';
      g.fillRect(x, y, iw, ih);
    }
  }

  // Crisp Architectural Walls
  g.strokeStyle = dark ? '#f0f0f0' : '#18181b';
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  for (const w of (p.walls || [])) {
    g.beginPath();
    g.moveTo(ox + w.x1 * sc, oy + w.y1 * sc);
    g.lineTo(ox + w.x2 * sc, oy + w.y2 * sc);
    g.stroke();
  }
}

async function renderProjectsList() {
  projects = await cloud.listProjects();
  document.getElementById('inRenameProj').value = plan.name;
  const list = document.getElementById('projectsList');
  list.innerHTML = '';
  for (const p of projects) {
    const isActive = p.id === plan.id;
    const card = document.createElement('div');
    card.className = 'proj-card' + (isActive ? ' active' : '');
    const typeLbl = (p.spaceType === 'garden' || p.groundImage) ? 'باغ و محوطه' : 'فضای داخلی';
    card.innerHTML = `
      <div class="proj-thumb-wrap">
        <canvas width="260" height="162"></canvas>
        ${isActive ? '<span class="proj-active-badge">فعال</span>' : ''}
        ${projects.length > 1 ? '<button type="button" class="proj-del-btn" title="حذف نقشه"><i data-lucide="trash-2" class="ico-xs"></i></button>' : ''}
      </div>
      <div class="proj-card-meta">
        <div class="proj-card-title">${p.name}</div>
        <div class="proj-card-sub">
          <span>${p.room?.w || 5}×${p.room?.h || 10} متر</span>
          <span>${typeLbl}</span>
        </div>
      </div>
    `;
    const thumbCv = card.querySelector('canvas');
    drawProjectThumb(thumbCv, p);

    // Whole card click opens the project immediately!
    card.onclick = () => {
      loadPlanIntoWorkspace(p);
      closeModal('modalProjects');
      showToast(`نقشه «${p.name}» باز شد`);
    };
    const delBtn = card.querySelector('.proj-del-btn');
    if (delBtn) delBtn.onclick = async e => {
      e.stopPropagation();
      await cloud.deleteProject(p.id);
      projects = await cloud.listProjects();
      if (plan.id === p.id) loadPlanIntoWorkspace(projects[0]);
      renderProjectsList();
    };
    list.appendChild(card);
  }
  if (window.lucide) window.lucide.createIcons();
}
document.getElementById('btnOpenProjects').onclick = () => { renderProjectsList(); openModal('modalProjects'); };
document.getElementById('btnNewDefaultProj').onclick = async () => {
  const np = createDefaultPlan('نقشه خانه ' + (projects.length + 1));
  await cloud.saveProject(np);
  loadPlanIntoWorkspace(np);
  closeModal('modalProjects');
  showToast('نقشه جدید ساخته شد');
};
const onboarding = initOnboarding({
  onCreatePlan: async newPlan => {
    await cloud.saveProject(newPlan);
    loadPlanIntoWorkspace(newPlan);
    if (viewer3D.initialized) {
      viewer3D.setCameraPreset('orbit', newPlan);
    }
    showToast(newPlan.spaceType === 'garden' ? 'زمین باغ با عکس هوایی آماده شد! 🛰️🌳' : 'نقشه جدید آماده شد! ✅');
  },
  onClose: () => closeModal('modalOnboarding'),
  showToast
});

document.getElementById('btnNewBlankProj').onclick = () => {
  closeModal('modalProjects');
  onboarding.open();
  openModal('modalOnboarding');
};
document.getElementById('btnRenameProj').onclick = async () => {
  const nm = document.getElementById('inRenameProj').value.trim();
  if (!nm) return;
  plan.name = nm;
  await cloud.saveProject(plan);
  syncUI(); renderProjectsList(); showToast('نام نقشه ذخیره شد');
};

// === SHARE & EXPORT MODAL ===
document.getElementById('btnShare').onclick = async () => {
  const { url } = await cloud.buildShareLink(plan);
  document.getElementById('shareUrlInput').value = url;
  openModal('modalShare');
};
document.getElementById('btnCopyShare').onclick = async () => {
  const val = document.getElementById('shareUrlInput').value;
  try { await navigator.clipboard.writeText(val); showToast('لینک اشتراک‌گذاری کپی شد ✅'); }
  catch { showToast('لینک را دستی انتخاب و کپی کنید'); }
};
document.getElementById('btnNativeShare').onclick = async () => {
  const url = document.getElementById('shareUrlInput').value;
  if (navigator.share) {
    try { await navigator.share({ title: plan.name, text: 'نقشه و چیدمان خانه ما رو ببین:', url }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(url); showToast('لینک کپی شد — در تلگرام/واتساپ پیست کنید'); } catch {}
  }
};
document.getElementById('btnExportPng').onclick = () => {
  const a = document.createElement('a');
  a.download = `${plan.name || 'plan'}-2D.png`;
  a.href = editor2D.captureDataURL();
  a.click();
};
document.getElementById('btnExport3dPng').onclick = async () => {
  if (!viewer3D.initialized) {
    const ok = await viewer3D.init();
    if (!ok) { showToast('موتور 3D بارگذاری نشد'); return; }
    viewer3D.rebuild(plan);
    viewer3D.setCameraPreset('eye-dining', plan);
  }
  const a = document.createElement('a');
  a.download = `${plan.name || 'plan'}-3D.png`;
  a.href = viewer3D.captureSnapshot();
  a.click();
};
document.getElementById('btnSaveJson').onclick = () => {
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${plan.name || 'plan'}.json`; a.click();
};
document.getElementById('btnLoadJson').onclick = () => document.getElementById('fileLoadJson').click();
document.getElementById('fileLoadJson').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = async () => {
    try {
      const p = JSON.parse(r.result);
      if (p?.room && Array.isArray(p.items)) {
        p.id = 'imp-' + Date.now();
        await cloud.saveProject(p);
        loadPlanIntoWorkspace(p);
        closeModal('modalShare');
        showToast('فایل پروژه بارگذاری شد ✅');
      }
    } catch { showToast('فایل نامعتبر بود'); }
  };
  r.readAsText(f);
};

// === REAL AI RENDER STUDIO ===
function renderRefGrid() {
  const grid = document.getElementById('aiRefGrid');
  grid.innerHTML = '';
  for (const ref of refGallery) {
    const div = document.createElement('div');
    div.className = 'ref-thumb' + (selectedRefs.has(ref.id) ? ' selected' : '');
    div.innerHTML = `<img src="${ref.url}" alt="${ref.label}" /><div class="ref-check">✓</div>`;
    div.title = ref.label;
    div.onclick = () => {
      if (selectedRefs.has(ref.id)) selectedRefs.delete(ref.id);
      else selectedRefs.add(ref.id);
      renderRefGrid();
    };
    grid.appendChild(div);
  }
}

async function captureCurrentForAI() {
  let snap = null;
  if (viewMode === '3d' && viewer3D.initialized) {
    snap = viewer3D.captureSnapshot();
  }
  if (!snap || snap.length < 200) {
    snap = editor2D.captureDataURL();
  }
  currentSnapUrl = snap;
  const img = document.getElementById('aiSnapPreview');
  if (img && snap) img.src = snap;
  const dl = document.getElementById('btnDownloadSnap');
  if (dl && snap) dl.href = snap;
}

function openRealStudio() {
  const cfg = getAISettings();
  document.getElementById('aiProvider').value = cfg.provider || 'free';
  document.getElementById('aiApiKey').value = cfg.apiKey || '';
  document.getElementById('aiProxyUrl').value = cfg.proxyUrl || '';
  renderRefGrid();
  captureCurrentForAI();
  openModal('modalReal');
}

document.getElementById('btnToggleAiAdv').onclick = () => {
  const box = document.getElementById('aiAdvBox');
  box.style.display = box.style.display === 'none' ? 'flex' : 'none';
};

document.getElementById('btnCopyAiPrompt').onclick = async () => {
  const prompt = buildArchitecturalPrompt(plan, document.getElementById('aiUserNote').value.trim());
  try {
    await navigator.clipboard.writeText(prompt);
    showToast('پرامپت دقیق کپی شد ✅');
  } catch {
    showToast('کپی انجام نشد');
  }
};

document.getElementById('btnRefreshSnap').onclick = captureCurrentForAI;
document.getElementById('btnUploadRef').onclick = () => document.getElementById('fileUploadRef').click();
document.getElementById('fileUploadRef').onchange = e => {
  for (const file of e.target.files) {
    const reader = new FileReader();
    reader.onload = () => {
      const id = 'up-' + Date.now() + Math.random().toString(36).slice(2, 5);
      refGallery.unshift({ id, label: file.name, url: reader.result });
      selectedRefs.add(id);
      renderRefGrid();
    };
    reader.readAsDataURL(file);
  }
};

document.getElementById('btnRunRealRender').onclick = async () => {
  const provider = document.getElementById('aiProvider').value;
  const apiKey = document.getElementById('aiApiKey').value.trim();
  const proxyUrl = document.getElementById('aiProxyUrl').value.trim();
  const userNote = document.getElementById('aiUserNote').value.trim();
  saveAISettings({ provider, apiKey, proxyUrl });

  const statusEl = document.getElementById('aiStatusText');
  const btn = document.getElementById('btnRunRealRender');
  const chosenUrls = refGallery.filter(r => selectedRefs.has(r.id)).map(r => r.url);
  const hasProxy = !!(proxyUrl || MANAGED_RENDER_PROXY_URL);
  const mode = (provider === 'free' || !apiKey) ? (hasProxy ? 'auto' : 'free') : 'direct';

  btn.disabled = true;
  statusEl.style.color = 'var(--muted)';
  statusEl.textContent = 'در حال تولید رندر واقعی از فضای خونه‌تون... (۱۰ تا ۲۵ ثانیه صبر کنید)';
  try {
    const outUrl = await generateRealRender({
      mode, provider, apiKey, proxyUrl,
      snapshotDataUrl: currentSnapUrl,
      refUrls: chosenUrls,
      plan, userNote,
      onStatus: msg => { statusEl.textContent = msg; }
    });
    document.getElementById('aiResultImg').src = outUrl;
    document.getElementById('aiDownloadLink').href = outUrl;
    document.getElementById('aiResultCard').style.display = 'flex';
    statusEl.style.color = 'var(--accent)';
    statusEl.textContent = 'خروجی Real آماده شد! ✅';
  } catch (err) {
    statusEl.style.color = 'var(--danger)';
    statusEl.textContent = 'خطا: ' + (err.message || err);
  } finally {
    btn.disabled = false;
  }
};

// === BOOTSTRAP ===
window.addEventListener('resize', () => {
  editor2D.resize();
  viewer3D.resize();
});

// === REAL RUG COMPARISON GALLERY (SINGLE + SIDE-BY-SIDE COMPARE) ===
let galIdx = 0;
let galCompare = false;

function renderGalleryModal() {
  const item = REAL_GALLERY[galIdx] || REAL_GALLERY[0];
  document.getElementById('galMainImg').src = item.url;
  document.getElementById('galMainTitle').textContent = item.title;
  document.getElementById('galMainTag').textContent = item.tag;
  document.getElementById('galMainDownload').href = item.url;

  document.getElementById('galSingleWrap').style.display = galCompare ? 'none' : 'flex';
  document.getElementById('galCompareWrap').style.display = galCompare ? 'grid' : 'none';
  document.getElementById('btnGalCompareToggle').classList.toggle('active', galCompare);

  const thumbs = document.getElementById('galThumbs');
  thumbs.innerHTML = '';
  REAL_GALLERY.forEach((g, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gal-thumb' + (!galCompare && idx === galIdx ? ' active' : '');
    b.innerHTML = `<img src="${g.url}" alt="${g.title}" loading="lazy" /><span>${g.title.split(':')[0]}</span>`;
    b.onclick = () => {
      if (galCompare) {
        document.getElementById('galSelB').value = String(idx);
        document.getElementById('galImgB').src = g.url;
      } else {
        galIdx = idx;
        renderGalleryModal();
      }
    };
    thumbs.appendChild(b);
  });
}

function initCompareSelects() {
  const selA = document.getElementById('galSelA');
  const selB = document.getElementById('galSelB');
  if (!selA || !selB || selA.options.length > 0) return;
  REAL_GALLERY.forEach((g, idx) => {
    selA.add(new Option(g.title, String(idx)));
    selB.add(new Option(g.title, String(idx)));
  });
  selA.value = '0';
  selB.value = '4';
  document.getElementById('galImgA').src = REAL_GALLERY[0].url;
  document.getElementById('galImgB').src = REAL_GALLERY[4].url;
  selA.onchange = () => { document.getElementById('galImgA').src = REAL_GALLERY[Number(selA.value)].url; };
  selB.onchange = () => { document.getElementById('galImgB').src = REAL_GALLERY[Number(selB.value)].url; };
}

function openRugGallery() {
  initCompareSelects();
  renderGalleryModal();
  openModal('modalGallery');
}

document.getElementById('btnOpenRugGallery').onclick = openRugGallery;
document.getElementById('btnOpenGalleryFromReal').onclick = () => {
  closeModal('modalReal');
  openRugGallery();
};
function stepGallery(delta) {
  galIdx = (galIdx + delta + REAL_GALLERY.length) % REAL_GALLERY.length;
  renderGalleryModal();
}
document.getElementById('galPrev').onclick = e => {
  e.preventDefault(); e.stopPropagation();
  stepGallery(-1);
};
document.getElementById('galNext').onclick = e => {
  e.preventDefault(); e.stopPropagation();
  stepGallery(1);
};
// Touch swipe left/right & keyboard arrows inside Gallery Modal
const galStage = document.getElementById('galStage');
if (galStage) {
  let swipeX = null;
  galStage.addEventListener('pointerdown', e => {
    if (e.target.closest('.gal-nav')) return;
    swipeX = e.clientX;
  });
  galStage.addEventListener('pointerup', e => {
    if (swipeX === null) return;
    const dx = e.clientX - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 40) stepGallery(dx > 0 ? -1 : 1);
  });
}
window.addEventListener('keydown', e => {
  const galModal = document.getElementById('modalGallery');
  if (!galModal || !galModal.classList.contains('open') || galCompare) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); stepGallery(1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepGallery(-1); }
});
document.getElementById('btnGalCompareToggle').onclick = () => {
  galCompare = !galCompare;
  initCompareSelects();
  renderGalleryModal();
};

// === INTERACTIVE SKETCH-TO-2D/3D FLOOR PLAN DRAWER ===
const sketchpad = initSketchpad({
  onToast: showToast,
  onComplete: async newPlan => {
    closeModal('modalSketchpad');
    await cloud.saveProject(newPlan);
    projects = await cloud.listProjects();
    loadPlanIntoWorkspace(newPlan);
    showToast(`نقشه «${newPlan.name}» ساخته شد! حالا می‌تونید در ۲بعدی یا ۳بعدی ویرایشش کنید`);
  }
});

function openSketchpadModal() {
  closeModal('modalOnboarding');
  closeModal('modalProjects');
  closeModal('modalWelcome');
  if (window.innerWidth <= 880) sidebar.classList.remove('open');
  sketchpad.open();
  openModal('modalSketchpad');
}

['btnOpenSketchArch', 'btnNewSketchProj', 'btnOnboardingSketch', 'btnWelcomeSketch'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.onclick = () => {
    if (id === 'btnWelcomeSketch') markWelcomed();
    openSketchpadModal();
  };
});

// === AUTOCAD DXF IMPORT & EXPORT ===
let cadRawText = '';
let cadFileName = '';
let cadParsedResult = null;

function handleExportDXF() {
  try {
    downloadDXF(plan);
    showToast(`فایل AutoCAD (${plan.name}.dxf) با لایه‌های استاندارد دانلود شد`);
  } catch (err) {
    showToast('خطا در ساخت فایل DXF: ' + (err.message || ''));
  }
}

['btnExportDxf', 'btnCadExportArch', 'btnExportDxfFromCad'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.onclick = handleExportDXF;
});

function openCadImportModal() {
  closeModal('modalOnboarding');
  closeModal('modalProjects');
  closeModal('modalShare');
  if (window.innerWidth <= 880) sidebar.classList.remove('open');
  openModal('modalCadImport');
}

['btnCadImportArch', 'btnCadImportProj', 'btnImportDxfShare', 'btnOnboardingCad'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.onclick = openCadImportModal;
});

function reparseLoadedDxf() {
  const warnBox = document.getElementById('cadWarnBox');
  const prevBox = document.getElementById('cadPreviewBox');
  const statsText = document.getElementById('cadStatsText');
  const confirmBtn = document.getElementById('btnCadConfirmImport');
  if (!cadRawText) return;
  try {
    const unitMode = document.getElementById('cadUnitSelect')?.value || 'auto';
    const ceilingH = parseFloat(document.getElementById('cadCeilH')?.value) || 2.95;
    cadParsedResult = parseDXFToPlan(cadRawText, cadFileName, { unitMode, ceilingH });
    const st = cadParsedResult.stats;
    warnBox.style.display = 'none';
    prevBox.style.display = 'block';
    statsText.textContent = `${st.wallsCount} دیوار • ${st.doorsCount} درب • ${st.windowsCount} پنجره • ${st.labelsCount} برچسب — ابعاد: ${st.roomW}×${st.roomH} متر — واحد: ${st.detectedUnit}`;
    confirmBtn.disabled = false;
  } catch (err) {
    cadParsedResult = null;
    prevBox.style.display = 'none';
    warnBox.style.display = 'block';
    warnBox.textContent = err.message || 'خطا در خواندن فایل DXF';
    confirmBtn.disabled = true;
  }
}

async function handleCadFile(file) {
  if (!file) return;
  const warnBox = document.getElementById('cadWarnBox');
  const prevBox = document.getElementById('cadPreviewBox');
  const confirmBtn = document.getElementById('btnCadConfirmImport');
  const nameEl = document.getElementById('cadFileName');

  if (/\.dwg$/i.test(file.name)) {
    cadRawText = '';
    cadParsedResult = null;
    prevBox.style.display = 'none';
    confirmBtn.disabled = true;
    nameEl.textContent = file.name;
    warnBox.style.display = 'block';
    warnBox.textContent = 'فایل‌های باینری .DWG مستقیماً در مرورگر خوانده نمی‌شوند. لطفاً در AutoCAD از منوی File ← Save As آن را با فرمت AutoCAD DXF ذخیره کرده و اینجا انتخاب کنید.';
    return;
  }

  cadFileName = file.name;
  nameEl.textContent = `فایل انتخاب‌شده: ${file.name}`;
  cadRawText = await file.text();
  reparseLoadedDxf();
}

const cadDropzone = document.getElementById('cadDropzone');
const fileLoadDxf = document.getElementById('fileLoadDxf');
if (cadDropzone && fileLoadDxf) {
  cadDropzone.onclick = () => fileLoadDxf.click();
  fileLoadDxf.onchange = e => { handleCadFile(e.target.files?.[0]); fileLoadDxf.value = ''; };
  cadDropzone.addEventListener('dragover', e => { e.preventDefault(); cadDropzone.classList.add('dragover'); });
  cadDropzone.addEventListener('dragleave', () => cadDropzone.classList.remove('dragover'));
  cadDropzone.addEventListener('drop', e => {
    e.preventDefault();
    cadDropzone.classList.remove('dragover');
    handleCadFile(e.dataTransfer?.files?.[0]);
  });
}
document.getElementById('cadUnitSelect')?.addEventListener('change', reparseLoadedDxf);
document.getElementById('cadCeilH')?.addEventListener('input', reparseLoadedDxf);

const btnCadConfirm = document.getElementById('btnCadConfirmImport');
if (btnCadConfirm) {
  btnCadConfirm.onclick = async () => {
    if (!cadParsedResult?.plan) return;
    const newPlan = cadParsedResult.plan;
    closeModal('modalCadImport');
    await cloud.saveProject(newPlan);
    projects = await cloud.listProjects();
    loadPlanIntoWorkspace(newPlan);
    showToast(`نقشه AutoCAD «${newPlan.name}» با ${cadParsedResult.stats.wallsCount} دیوار وارد شد`);
  };
}

// === HOMESTYLER-INSPIRED LIVE 2D MINI-MAP INSIDE 3D + TELEPORT ===
let miniMapBounds = null;
function renderMiniMap3D(pose = null) {
  const cv = document.getElementById('miniMapCanvas');
  if (!cv || viewMode !== '3d') return;
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const dark = document.body.classList.contains('dark');
  g.clearRect(0, 0, W, H);
  g.fillStyle = dark ? '#161a22' : '#f4f2ec';
  g.fillRect(0, 0, W, H);

  let minX = 0, minY = 0, maxX = plan.room.w || 5, maxY = plan.room.h || 10;
  for (const w of (plan.walls || [])) {
    minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
  }
  const pad = 12;
  const sc = Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxY - minY));
  const ox = (W - (maxX - minX) * sc) / 2 - minX * sc;
  const oy = (H - (maxY - minY) * sc) / 2 - minY * sc;
  miniMapBounds = { ox, oy, sc };

  // Subtle floor zones
  for (const it of (plan.items || [])) {
    if (!it.type.startsWith('zone-') || it.visible === false) continue;
    g.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(205,192,174,0.38)';
    g.fillRect(ox + (it.x - it.w / 2) * sc, oy + (it.y - it.h / 2) * sc, it.w * sc, it.h * sc);
  }
  // Main hall floor
  g.fillStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(218,205,186,0.45)';
  g.fillRect(ox, oy, plan.room.w * sc, plan.room.h * sc);

  // Crisp walls
  g.strokeStyle = dark ? '#e2e8f0' : '#252b34';
  g.lineWidth = 2;
  g.lineCap = 'round';
  for (const w of (plan.walls || [])) {
    g.beginPath();
    g.moveTo(ox + w.x1 * sc, oy + w.y1 * sc);
    g.lineTo(ox + w.x2 * sc, oy + w.y2 * sc);
    g.stroke();
  }

  // Live Camera Position & Viewing FOV Cone!
  const p = pose || viewer3D.getCameraPose();
  if (p) {
    const cx = ox + p.x * sc, cy = oy + p.y * sc;
    g.save();
    g.translate(cx, cy);
    g.rotate(p.angle);
    g.fillStyle = 'rgba(14, 165, 233, 0.28)';
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 22, -0.45, 0.45); g.closePath(); g.fill();
    g.fillStyle = '#0ea5e9';
    g.strokeStyle = '#ffffff'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 4.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }
}

const miniMapCanvas = document.getElementById('miniMapCanvas');
if (miniMapCanvas) {
  miniMapCanvas.addEventListener('click', e => {
    if (!miniMapBounds) return;
    const r = miniMapCanvas.getBoundingClientRect();
    const px = (e.clientX - r.left) * (miniMapCanvas.width / r.width);
    const py = (e.clientY - r.top) * (miniMapCanvas.height / r.height);
    const mx = (px - miniMapBounds.ox) / miniMapBounds.sc;
    const my = (py - miniMapBounds.oy) / miniMapBounds.sc;
    viewer3D.teleportTo(mx, my);
    showToast('دوربین به نقطه انتخابی منتقل شد');
  });
}
document.getElementById('btnMiniTo2D')?.addEventListener('click', () => setViewMode('2d'));
document.getElementById('btnToggleMiniMap')?.addEventListener('click', e => {
  const box = document.getElementById('miniMap3D');
  if (!box) return;
  const col = box.classList.toggle('collapsed');
  e.currentTarget.textContent = col ? '+' : '—';
  if (!col) renderMiniMap3D();
});

// === HOMESTYLER-INSPIRED MATERIAL & WALL COLOR CUSTOMIZER ===
function applyThemeStyle(patch) {
  plan.theme = { ...(plan.theme || {}), ...patch };
  commitChange();
  if (viewMode === '3d') viewer3D.rebuild(plan);
  document.querySelectorAll('[data-floor-style]').forEach(b => {
    b.classList.toggle('active', b.dataset.floorStyle === (plan.theme.floorStyle || 'marble'));
  });
  document.querySelectorAll('[data-wall-col]').forEach(b => {
    b.classList.toggle('active', b.dataset.wallCol.toLowerCase() === (plan.theme.wallColor || '#e6e1d8').toLowerCase());
  });
}
document.querySelectorAll('[data-floor-style]').forEach(b => {
  b.onclick = () => {
    applyThemeStyle({ floorStyle: b.dataset.floorStyle });
    showToast(`کف‌پوش به «${b.textContent}» تغییر کرد`);
  };
});
document.querySelectorAll('[data-wall-col]').forEach(b => {
  b.onclick = () => {
    const col = b.dataset.wallCol;
    const pk = document.getElementById('inWallColorCustom');
    if (pk) pk.value = col;
    applyThemeStyle({ wallColor: col });
    showToast('رنگ دیوارها به‌روز شد');
  };
});
document.getElementById('inWallColorCustom')?.addEventListener('input', e => {
  applyThemeStyle({ wallColor: e.target.value });
});

// === 1-CLICK DRAW ROOM (4 WALLS + FLOOR ZONE AT ONCE!) ===
document.getElementById('btnAddRoomBox')?.addEventListener('click', () => {
  const ch = plan.room.ceilingH || 2.95;
  const cx = +(plan.room.w + 2.2).toFixed(2);
  const cy = +(plan.room.h * 0.5).toFixed(2);
  const rw = 3.6, rh = 3.2;
  const x1 = +(cx - rw / 2).toFixed(2), x2 = +(cx + rw / 2).toFixed(2);
  const y1 = +(cy - rh / 2).toFixed(2), y2 = +(cy + rh / 2).toFixed(2);
  const ts = Date.now().toString(36);
  plan.walls.push(
    { id: `w-rm-${ts}-1`, name: 'دیوار اتاق بالا',  x1, y1, x2, y2: y1, thickness: 0.16, height: ch, color: '#f3f1ec' },
    { id: `w-rm-${ts}-2`, name: 'دیوار اتاق راست',  x1: x2, y1, x2, y2, thickness: 0.16, height: ch, color: '#f3f1ec' },
    { id: `w-rm-${ts}-3`, name: 'دیوار اتاق پایین', x1, y1: y2, x2, y2, thickness: 0.16, height: ch, color: '#f3f1ec' },
    { id: `w-rm-${ts}-4`, name: 'دیوار اتاق چپ',    x1, y1, x2: x1, y2: +(y2 - 0.95).toFixed(2), thickness: 0.16, height: ch, color: '#f3f1ec' }
  );
  plan.items.push(
    { id: `zone-rm-${ts}`, type: 'zone-room', name: 'اتاق جدید', x: cx, y: cy, w: rw, h: rh, angle: 0, color: '#eef2f5', stroke: '#64748b', visible: true, locked: false, z: -2 },
    { id: `door-rm-${ts}`, type: 'door', name: 'درب اتاق جدید', x: x1, y: +(y2 - 0.48).toFixed(2), w: 0.85, h: 0.85, angle: 90, color: '#cbd5e1', stroke: '#64748b', visible: true, locked: false, z: 4 }
  );
  commitChange(); syncUI(); editor2D.fitView();
  if (viewMode === '3d') viewer3D.rebuild(plan);
  showToast('اتاق آماده (۴ دیوار + درب) اضافه شد');
});

// === 1-CLICK TOP BAR UPLOAD / DOWNLOAD MENU, 2D CAMERA JUMP & COOHOM LIGHTING MOODS ===
const ioPop = document.getElementById('ioPopover');
document.getElementById('btnQuickIO')?.addEventListener('click', e => {
  e.stopPropagation();
  ioPop?.classList.toggle('open');
});
document.addEventListener('click', e => {
  if (ioPop && !ioPop.contains(e.target) && !e.target.closest('#btnQuickIO')) ioPop.classList.remove('open');
});
const closeIO = () => ioPop?.classList.remove('open');
document.getElementById('ioCadIn')?.addEventListener('click', () => { closeIO(); openCadImportModal(); });
document.getElementById('ioCadOut')?.addEventListener('click', () => { closeIO(); handleExportDXF(); });
document.getElementById('ioPng2D')?.addEventListener('click', () => { closeIO(); document.getElementById('btnExportPng')?.click(); });
document.getElementById('ioPng3D')?.addEventListener('click', () => { closeIO(); document.getElementById('btnExport3dPng')?.click(); });
document.getElementById('ioJsonOut')?.addEventListener('click', () => { closeIO(); document.getElementById('btnSaveJson')?.click(); });
document.getElementById('ioJsonIn')?.addEventListener('click', () => { closeIO(); document.getElementById('btnLoadJson')?.click(); });

document.getElementById('btnJump3DFromPin')?.addEventListener('click', () => open3DAtPin(editor2D.cameraPin));
document.getElementById('btnMiniTo3D')?.addEventListener('click', () => open3DAtPin(editor2D.cameraPin));
document.getElementById('mini3DCanvas')?.addEventListener('click', () => open3DAtPin(editor2D.cameraPin));
document.getElementById('btnToggleMini3D')?.addEventListener('click', e => {
  const box = document.getElementById('mini3DPreview');
  if (!box) return;
  const col = box.classList.toggle('collapsed');
  e.currentTarget.textContent = col ? '+' : '—';
  if (!col) scheduleMini3DPreview(true);
});

// Live throttled 3D interior preview inside 2D mode!
let mini3DTimer = null;
let mini3DNeedsRebuild = true;
function scheduleMini3DPreview(rebuild = false) {
  if (rebuild) mini3DNeedsRebuild = true;
  if (viewMode !== '2d') return;
  const box = document.getElementById('mini3DPreview');
  const cv = document.getElementById('mini3DCanvas');
  if (!box || !cv || box.classList.contains('collapsed')) return;
  if (mini3DTimer) return;
  mini3DTimer = setTimeout(async () => {
    mini3DTimer = null;
    if (viewMode !== '2d') return;
    const doRebuild = mini3DNeedsRebuild;
    mini3DNeedsRebuild = false;
    await viewer3D.renderPoseToCanvas(editor2D.cameraPin, cv, plan, doRebuild);
  }, 90);
}

document.querySelectorAll('[data-mood]').forEach(btn => {
  btn.onclick = () => {
    const mood = btn.dataset.mood;
    document.querySelectorAll('[data-mood]').forEach(b => b.classList.toggle('active', b === btn));
    viewer3D.setLightingMood(mood);
    const names = { day: 'نور روز روشن', sunset: 'غروب طلایی', night: 'شب دنج و گرم' };
    showToast(`حالت نورپردازی: ${names[mood] || mood}`);
  };
});

let currentContextGuideCat = 'rug';
function updateContextGuidePill() {
  const pill = document.getElementById('contextGuidePill');
  const txt = document.getElementById('contextGuideText');
  if (!pill || !txt) return;

  const sel = editor2D.selected;
  const selItem = sel?.kind === 'item' ? (plan.items || []).find(i => i.id === sel.id) : null;

  let cat = 'living';
  let hint = 'نکته چیدمان: فاصله مبل تا میز ۴۰–۵۰ سانت';

  if (plan.spaceType === 'garden' || ['pool', 'villa', 'gazebo', 'tree', 'path'].includes(selItem?.type)) {
    cat = 'garden';
    hint = 'نکته باغ: فاصله استخر تا درختان حداقل ۲ متر';
  } else if (selItem?.type === 'rug' || (!selItem && activeTab === 'furn' && activeAssetCat === 'rug')) {
    cat = 'rug';
    hint = 'نکته فرش: ۲۰ سانت پایه مبل روی فرش بیفتد';
  } else if (['island', 'cabinet', 'stool', 'dining'].includes(selItem?.type)) {
    cat = 'kitchen';
    hint = 'نکته فضا: فاصله جزیره تا کابینت ۱۰۰–۱۲۰ سانت';
  } else if (['sofa', 'sofa-console', 'armchair', 'coffee', 'tv'].includes(selItem?.type) || activeTab === 'furn') {
    cat = 'living';
    hint = 'نکته مبلمان: فاصله مبل تا میز ۴۰–۵۰ سانت';
  } else if (activeTab === 'arch') {
    cat = 'kitchen';
    hint = 'نکته معماری: مسیر رفت‌وآمد اصلی ۸۰+ سانت';
  }

  currentContextGuideCat = cat;
  txt.textContent = hint;
}

const contextGuidePill = document.getElementById('contextGuidePill');
if (contextGuidePill) {
  contextGuidePill.onclick = () => openDesignGuide(currentContextGuideCat);
}

// === ERGONOMIC DESIGN GUIDE & LIVE AUDIT MODAL ===
let activeGuideCat = 'living';
function renderDesignGuide(cat = activeGuideCat) {
  activeGuideCat = cat;
  document.querySelectorAll('[data-guide-cat]').forEach(b => b.classList.toggle('active', b.dataset.guideCat === cat));

  const auditEl = document.getElementById('guideAuditList');
  if (auditEl) {
    const checks = auditPlan(plan);
    auditEl.innerHTML = checks.map(c =>
      `<div class="audit-row ${c.ok ? 'ok' : 'warn'}"><span>${c.ok ? '✅' : '💡'}</span><span>${c.text}</span></div>`
    ).join('');
  }

  const rulesEl = document.getElementById('guideRulesList');
  const data = GUIDE_CATEGORIES[cat] || GUIDE_CATEGORIES.living;
  if (rulesEl && data) {
    rulesEl.innerHTML = data.rules.map(r => `
      <div class="guide-rule-card">
        <div class="guide-rule-ico">${r.icon}</div>
        <div style="flex:1;min-width:0;">
          <div class="guide-rule-head"><b>${r.title}</b><span class="guide-rule-val">${r.value}</span></div>
          <div class="guide-rule-desc">${r.desc}</div>
        </div>
      </div>
    `).join('');
  }
}

function openDesignGuide(cat) {
  const defaultCat = cat || (plan.spaceType === 'garden' ? 'garden' : 'living');
  renderDesignGuide(defaultCat);
  openModal('modalGuide');
}

document.querySelectorAll('[data-guide-cat]').forEach(b => {
  b.onclick = () => renderDesignGuide(b.dataset.guideCat);
});
document.querySelectorAll('[data-open-guide]').forEach(b => {
  b.onclick = () => openDesignGuide(b.dataset.openGuide);
});
const btnOpenGuidePop = document.getElementById('btnOpenGuidePop');
if (btnOpenGuidePop) {
  btnOpenGuidePop.onclick = () => {
    document.getElementById('viewPopover')?.classList.remove('open');
    openDesignGuide();
  };
}

// === FIRST-VISIT WELCOME SHEET (LOGIN + ONBOARDING) ===
function markWelcomed() {
  try { localStorage.setItem('hs_welcomed_v1', '1'); } catch {}
}
document.getElementById('btnWelcomeGoogle').onclick = async () => {
  markWelcomed();
  try { await cloud.signInWithGoogle(); }
  catch (err) { showToast(err.message || 'خطا در ورود با گوگل'); }
};
document.getElementById('btnWelcomeEmail').onclick = () => {
  markWelcomed();
  closeModal('modalWelcome');
  syncAuthUI();
  openModal('modalAuth');
};
document.getElementById('btnWelcomeNewHome').onclick = () => {
  markWelcomed();
  closeModal('modalWelcome');
  onboarding.open('apartment', 1);
  openModal('modalOnboarding');
};
document.getElementById('btnWelcomeNewGarden').onclick = () => {
  markWelcomed();
  closeModal('modalWelcome');
  onboarding.open('garden', 2);
  openModal('modalOnboarding');
};
document.getElementById('btnWelcomeGuest').onclick = () => {
  markWelcomed();
  closeModal('modalWelcome');
};

async function boot() {
  if (window.lucide) window.lucide.createIcons();
  // Restore user's saved Light / Dark mode preference
  try {
    if (localStorage.getItem('hs_theme') === 'dark') applyTheme(true, false);
  } catch {}
  // On mobile, start the mini 3D preview collapsed so 2D boots instantaneously without loading Three.js!
  if (window.innerWidth <= 880) {
    const miniBox = document.getElementById('mini3DPreview');
    const toggleBtn = document.getElementById('btnToggleMini3D');
    if (miniBox) miniBox.classList.add('collapsed');
    if (toggleBtn) toggleBtn.textContent = '+';
  }
  await cloud.init();
  syncAuthUI();
  const shared = await cloud.loadSharedFromUrl();
  if (shared) {
    loadPlanIntoWorkspace(shared);
    showToast('نقشه اشتراکی با موفقیت باز شد 🔗');
  } else {
    projects = await cloud.listProjects();
    loadPlanIntoWorkspace(projects[0]);
    if (cloud.user) {
      markWelcomed();
    } else if (!localStorage.getItem('hs_welcomed_v1')) {
      openModal('modalWelcome');
    }
  }
  editor2D.resize();
}

boot();
