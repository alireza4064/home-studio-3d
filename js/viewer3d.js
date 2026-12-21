// Architectural-Grade 3D WebGL Viewer & Walkthrough (Three.js)
// Upgraded with: procedural walnut wood-grain, veined marble porcelain, baseboards,
// sheer linen curtains, kitchen marble backsplash + stove/sink + wood-framed fridge + coffee bar,
// plush rounded sofas, curved-arm terracotta armchairs, sculptural coffee table decor, and Walk Mode!

let THREE = null;
let OrbitControls = null;

async function loadThree() {
  if (THREE && OrbitControls) return true;
  const cdns = [
    ['three', 'three/addons/controls/OrbitControls.js'],
    ['https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js', 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/controls/OrbitControls.js']
  ];
  for (const [tUrl, oUrl] of cdns) {
    try {
      const [tMod, oMod] = await Promise.all([import(tUrl), import(oUrl)]);
      THREE = tMod; OrbitControls = oMod.OrbitControls;
      return true;
    } catch (e) { console.warn('Three.js load failed:', tUrl, e); }
  }
  return false;
}

export class Viewer3D {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.cb = callbacks;
    this.initialized = false;
    this.showCeiling = false;
    this.walkMode = false;
    this.selectedId = null;

    this.sceneGroup = null;
    this.itemGroups = new Map();
    this.doorStates = new Map(); // id -> boolean (open/closed)
    this.selRing = null;
    this.animId = null;
    this.isActive = true;
    this._texCache = new Map();

    this.walkYaw = 0;
    this.walkPitch = -0.05;
    this.walkKeys = { fwd: false, back: false, left: false, right: false };
    this._lookDrag = null;
    this._tapStart = null;
  }

  async init() {
    if (this.initialized) return true;
    const loaded = await loadThree();
    if (!loaded) return false;
    this.initialized = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeae9e4);
    this.scene.fog = new THREE.Fog(0xeae9e4, 22, 48);

    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.08, 100);
    this.camera.position.set(2.5, 10.5, 15.5);

    const isMobile = window.innerWidth <= 880;
    this.renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: isMobile ? 'low-power' : 'default', preserveDrawingBuffer: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.92;
    this.controls.panSpeed = 0.95;
    this.controls.zoomSpeed = 1.15;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 65;
    this.controls.target.set(2.5, 0.8, 6.0);
    // Battery Saver: wake WebGL ONLY when camera/controls actually move!
    this.controls.addEventListener('change', () => this.requestRender(500));
    this.controls.addEventListener('start', () => this.requestRender(900));

    // Rich 3-Point Natural Architectural Daylight
    const hemi = new THREE.HemisphereLight(0xfffaf0, 0xd4cfc7, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.45);
    sun.position.set(13, 12, 3);
    sun.castShadow = true;
    const smSize = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(smSize, smSize);
    sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);

    const bounce = new THREE.DirectionalLight(0xeef5ff, 0.55);
    bounce.position.set(-9, 8, 11);
    this.scene.add(bounce);

    const warmInterior = new THREE.PointLight(0xffe9c8, 0.65, 16);
    warmInterior.position.set(2.5, 2.7, 8.2);
    this.scene.add(warmInterior);

    this.sceneGroup = new THREE.Group();
    this.scene.add(this.sceneGroup);

    this.raycaster = new THREE.Raycaster();
    this._bindInteractions();

    // TRUE ON-DEMAND RENDER LOOP (0.0% GPU/Battery when idle!)
    this._renderUntil = performance.now() + 800;
    let lastT = performance.now();
    const animate = now => {
      const anyKey = this.walkKeys.fwd || this.walkKeys.back || this.walkKeys.left || this.walkKeys.right || this._lookDrag;
      if (!this.isActive || document.hidden || (!anyKey && now > this._renderUntil)) {
        this.animId = null;
        return;
      }
      this.animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      if (this.walkMode) {
        this._stepWalk(dt);
      } else {
        if (anyKey) this._stepOrbitKeyboard(dt);
        this.controls.update();
      }
      this.renderer.render(this.scene, this.camera);
    };
    this._animateFn = animate;

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.isActive) this.requestRender(400);
    });

    this.requestRender(800);
    return true;
  }

  requestRender(durationMs = 550) {
    if (!this.initialized || !this.isActive) return;
    this._renderUntil = Math.max(this._renderUntil || 0, performance.now() + durationMs);
    if (!this.animId && this._animateFn) {
      this._animateFn(performance.now());
    }
  }

  setActive(active) {
    this.isActive = Boolean(active);
    if (this.isActive) this.requestRender(600);
  }

  _bindInteractions() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', e => {
      this._tapStart = { x: e.clientX, y: e.clientY, t: Date.now() };
      if (this.walkMode) {
        dom.setPointerCapture(e.pointerId);
        this._lookDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.walkYaw, pitch: this.walkPitch };
      }
    });
    dom.addEventListener('pointermove', e => {
      if (this.walkMode && this._lookDrag && this._lookDrag.id === e.pointerId) {
        this.walkYaw = this._lookDrag.yaw + (e.clientX - this._lookDrag.x) * 0.006;
        this.walkPitch = Math.max(-0.72, Math.min(0.72, this._lookDrag.pitch + (e.clientY - this._lookDrag.y) * 0.005));
        this._applyWalkCameraLook();
        this.requestRender(500);
      }
    });
    dom.addEventListener('pointerup', e => {
      if (this._lookDrag && this._lookDrag.id === e.pointerId) this._lookDrag = null;
      if (this._tapStart) {
        if (Math.hypot(e.clientX - this._tapStart.x, e.clientY - this._tapStart.y) < 10 && Date.now() - this._tapStart.t < 350) {
          this._raycastSelect(e.clientX, e.clientY);
        }
        this._tapStart = null;
      }
    });
    window.addEventListener('keydown', e => {
      if (!this.isActive || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const k = e.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp')    { if (k.startsWith('Arrow')) e.preventDefault(); this.walkKeys.fwd = true; this.requestRender(1200); }
      if (k === 's' || k === 'S' || k === 'ArrowDown')  { if (k.startsWith('Arrow')) e.preventDefault(); this.walkKeys.back = true; this.requestRender(1200); }
      if (k === 'a' || k === 'A' || k === 'ArrowLeft')  { if (k.startsWith('Arrow')) e.preventDefault(); this.walkKeys.left = true; this.requestRender(1200); }
      if (k === 'd' || k === 'D' || k === 'ArrowRight') { if (k.startsWith('Arrow')) e.preventDefault(); this.walkKeys.right = true; this.requestRender(1200); }
      if (this.walkMode && (k === 'q' || k === 'Q')) { this.walkYaw += 0.14; this._applyWalkCameraLook(); this.requestRender(400); }
      if (this.walkMode && (k === 'e' || k === 'E')) { this.walkYaw -= 0.14; this._applyWalkCameraLook(); this.requestRender(400); }
    });
    window.addEventListener('keyup', e => {
      const k = e.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') this.walkKeys.fwd = false;
      if (k === 's' || k === 'S' || k === 'ArrowDown') this.walkKeys.back = false;
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') this.walkKeys.left = false;
      if (k === 'd' || k === 'D' || k === 'ArrowRight') this.walkKeys.right = false;
    });
  }

  _raycastSelect(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.itemGroups.values()], true);
    if (hits.length > 0) {
      let obj = hits[0].object;
      while (obj && !obj.userData?.itemId) obj = obj.parent;
      if (obj?.userData?.itemId) {
        const id = obj.userData.itemId;
        // Interactive Door Open/Close Toggle on click/tap!
        if (obj.userData.isDoor) {
          const nextOpen = !this.doorStates.get(id);
          this.doorStates.set(id, nextOpen);
          if (obj.userData.doorKind === 'slide' && obj.userData.doorPanel) {
            obj.userData.doorPanel.position.z = nextOpen ? (obj.userData.slideDist || 0.82) : 0;
          } else if (obj.userData.doorPivot) {
            obj.userData.doorPivot.rotation.y = nextOpen ? Math.PI * 0.48 : 0;
          }
          this.requestRender(400);
          this.cb.onDoorToggle?.(obj.userData.doorName || 'درب', nextOpen);
          return;
        }
        this.setSelectedId(id); this.cb.onSelectItem?.(id); return;
      }
    }
    this.setSelectedId(null); this.cb.onSelectItem?.(null);
  }

  setSelectedId(id) { this.selectedId = id; this._updateSelectionRing(); }

  _updateSelectionRing() {
    if (!this.initialized) return;
    if (this.selRing) {
      this.sceneGroup.remove(this.selRing);
      this.selRing.geometry.dispose(); this.selRing.material.dispose(); this.selRing = null;
    }
    if (!this.selectedId || !this.itemGroups.has(this.selectedId)) return;
    const grp = this.itemGroups.get(this.selectedId);
    const { w = 1, h = 1 } = grp.userData;
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.14, 0.04, h + 0.14));
    this.selRing = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xd95d39 }));
    this.selRing.position.set(grp.position.x, 0.04, grp.position.z);
    this.selRing.rotation.y = grp.rotation.y;
    this.sceneGroup.add(this.selRing);
  }

  setWalkMode(enabled, state) {
    this.walkMode = enabled;
    if (!this.initialized) return;
    this.controls.enabled = !enabled;
    if (enabled && state) {
      this.camera.position.set(state.room.w * 0.5, 1.60, 2.2);
      this.walkYaw = 0; this.walkPitch = -0.05;
      this._applyWalkCameraLook();
    }
  }

  setWalkInput(dir, active) {
    if (dir in this.walkKeys) {
      this.walkKeys[dir] = active;
      if (active) this.requestRender(1200);
    }
  }

  _applyWalkCameraLook() {
    const dir = new THREE.Vector3(Math.sin(this.walkYaw) * Math.cos(this.walkPitch), Math.sin(this.walkPitch), Math.cos(this.walkYaw) * Math.cos(this.walkPitch));
    this.camera.lookAt(this.camera.position.clone().add(dir));
  }

  _stepWalk(dt) {
    const speed = 3.4 * dt;
    const fwd = new THREE.Vector3(Math.sin(this.walkYaw), 0, Math.cos(this.walkYaw));
    const right = new THREE.Vector3(-Math.cos(this.walkYaw), 0, Math.sin(this.walkYaw));
    if (this.walkKeys.fwd) this.camera.position.addScaledVector(fwd, speed);
    if (this.walkKeys.back) this.camera.position.addScaledVector(fwd, -speed);
    if (this.walkKeys.right) this.camera.position.addScaledVector(right, speed);
    if (this.walkKeys.left) this.camera.position.addScaledVector(right, -speed);
    this.camera.position.y = 1.60;
    this._applyWalkCameraLook();
  }

  _stepOrbitKeyboard(dt) {
    const speed = 4.2 * dt;
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const delta = new THREE.Vector3();
    if (this.walkKeys.fwd) delta.addScaledVector(fwd, speed);
    if (this.walkKeys.back) delta.addScaledVector(fwd, -speed);
    if (this.walkKeys.right) delta.addScaledVector(right, speed);
    if (this.walkKeys.left) delta.addScaledVector(right, -speed);
    this.camera.position.add(delta);
    this.controls.target.add(delta);
  }

  resize() {
    if (!this.initialized) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (w < 2 || h < 2) return;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
    this.requestRender(300);
  }

  setDark(isDark) {
    if (!this.initialized) return;
    const col = isDark ? 0x0d1016 : 0xeae9e4;
    this.scene.background = new THREE.Color(col);
    this.scene.fog = new THREE.Fog(col, 45, 160);
    this.requestRender(300);
  }

  setCeilingVisible(vis, state) { this.showCeiling = vis; if (state) this.rebuild(state); }

  setCameraPreset(preset, state) {
    if (!this.initialized) return;
    this.walkMode = false; this.controls.enabled = true;
    const rw = state.room.w, rh = state.room.h;
    const span = Math.max(rw, rh, 10);
    if (preset === 'orbit') { this.camera.position.set(rw * 0.5 - span * 0.42, span * 0.78, rh + span * 0.52); this.controls.target.set(rw * 0.45, 0.9, rh * 0.52); }
    else if (preset === 'eye-dining') { this.camera.position.set(rw * 0.5, 1.62, Math.min(2.0, rh * 0.15)); this.controls.target.set(rw * 0.48, 1.15, rh * 0.85); }
    else if (preset === 'eye-tv') { this.camera.position.set(rw * 0.5, 1.62, rh - Math.min(1.5, rh * 0.15)); this.controls.target.set(rw * 0.5, 1.1, rh * 0.2); }
    else if (preset === 'top') { this.camera.position.set(rw * 0.5, span * 1.45, rh * 0.5 + 0.01); this.controls.target.set(rw * 0.5, 0, rh * 0.5); }
    this.controls.update();
    this.requestRender(500);
  }

  captureSnapshot() {
    if (!this.initialized) return null;
    const hadRing = !!this.selRing;
    if (this.selRing) this.selRing.visible = false;
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.92);
    if (hadRing && this.selRing) this.selRing.visible = true;
    return url;
  }

  // === PROCEDURAL HIGH-RES ARCHITECTURAL TEXTURES ===
  _makeWoodTexture(baseHex = '#9c663d', grainHex = '#7c4c28') {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = baseHex; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = grainHex; g.globalAlpha = 0.28;
    for (let i = 0; i < 65; i++) {
      const y = (i / 65) * 512;
      g.lineWidth = 1 + (i % 3);
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(170, y + Math.sin(i) * 8, 340, y - Math.cos(i) * 8, 512, y); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  _makeGrassTexture(kind = 'grass') {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    if (kind === 'courtyard') {
      g.fillStyle = '#dcd6ca'; g.fillRect(0, 0, 512, 512);
      g.strokeStyle = 'rgba(110,102,90,0.28)'; g.lineWidth = 2;
      for (let i = 0; i <= 512; i += 64) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
      }
      for (let i = 0; i < 600; i++) {
        g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(90,82,70,0.08)';
        g.fillRect((i * 73) % 512, (i * 137) % 512, 4, 4);
      }
    } else {
      g.fillStyle = kind === 'orchard' ? '#8ea06e' : '#7ba65b';
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2400; i++) {
        const x = (i * 97) % 512, y = (i * 173) % 512;
        g.fillStyle = i % 3 === 0 ? 'rgba(65,110,45,0.22)' : (i % 3 === 1 ? 'rgba(155,195,105,0.18)' : 'rgba(95,135,62,0.16)');
        g.fillRect(x, y, 6 + (i % 7), 4 + (i % 5));
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.anisotropy = this.renderer ? Math.min(16, this.renderer.capabilities.getMaxAnisotropy()) : 8;
    return tex;
  }

  _makeMarbleTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#e7e9ec'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(255,255,255,0.88)'; g.lineWidth = 3.5;
    for (let i = 0; i < 7; i++) {
      g.beginPath(); g.moveTo(0, i * 74 + 18);
      g.bezierCurveTo(160, i * 74 + 54, 340, i * 74 - 22, 512, i * 74 + 28); g.stroke();
    }
    g.strokeStyle = 'rgba(140,150,160,0.22)'; g.lineWidth = 2; g.strokeRect(1, 1, 510, 510);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5, 11);
    return tex;
  }

  _makeRugTexture(rugStyle) {
    const styles = {
      'vintage-sage':  { bg: '#ece5d6', border: '#5c7864', motif: '#4e6b57', accent: '#c9623c' },
      'sultan-terra':  { bg: '#f2ead9', border: '#b85630', motif: '#c85a32', accent: '#486c60' },
      'ivory-minimal': { bg: '#f6f2ea', border: '#c4b8a4', motif: '#b5a996', accent: '#cfc5b4' },
      'sage-modern':   { bg: '#d7e0d8', border: '#617c67', motif: '#4d6a54', accent: '#c8734d' },
      'warm-greige':   { bg: '#e1dbd1', border: '#8c8173', motif: '#796f62', accent: '#b86c4b' }
    };
    const st = styles[rugStyle] || styles['vintage-sage'];
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = st.bg; g.fillRect(0, 0, 512, 512);
    // Subtle distressed vintage wash lines
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (let y = 0; y < 512; y += 6) g.fillRect(0, y, 512, 2);
    g.strokeStyle = st.border; g.lineWidth = 10; g.globalAlpha = 0.5; g.strokeRect(22, 22, 468, 468);
    g.lineWidth = 4; g.strokeRect(40, 40, 432, 432);
    g.globalAlpha = 0.44;
    for (let r = 0; r < 5; r++) {
      for (let col = 0; col < 4; col++) {
        const mx = 96 + col * 106, my = 86 + r * 84;
        g.fillStyle = (r + col) % 2 === 0 ? st.motif : st.accent;
        g.beginPath(); g.moveTo(mx, my - 28); g.lineTo(mx + 15, my); g.lineTo(mx, my + 28); g.lineTo(mx - 15, my); g.closePath(); g.fill();
      }
    }
    return new THREE.CanvasTexture(c);
  }

  _clearGroup() {
    this.itemGroups.clear(); this.selRing = null;
    while (this.sceneGroup.children.length > 0) {
      const obj = this.sceneGroup.children[0];
      this.sceneGroup.remove(obj);
      obj.traverse?.(child => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
    }
  }

  rebuild(state) {
    if (!this.initialized) return;
    this._clearGroup();

    const rw = state.room.w, rh = state.room.h, ch = state.room.ceilingH || 2.95;
    const woodTex = this._makeWoodTexture('#a16a40', '#734521');
    const woodDarkTex = this._makeWoodTexture('#7c4c29', '#543016');

    const matWall = new THREE.MeshStandardMaterial({ color: 0xf8f6f2, roughness: 0.90 });
    const matBaseboard = new THREE.MeshStandardMaterial({ color: 0xe2e0dc, roughness: 0.65 });
    const matWood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.52 });
    const matWoodDark = new THREE.MeshStandardMaterial({ map: woodDarkTex, roughness: 0.48 });
    const matCreamCab = new THREE.MeshStandardMaterial({ color: 0xe0d8c9, roughness: 0.62 });
    const matSofa = new THREE.MeshStandardMaterial({ color: 0xf5f1e8, roughness: 0.92 });
    const matTerra = new THREE.MeshStandardMaterial({ color: 0xcf5d36, roughness: 0.86 });
    const matGlass = new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.30, roughness: 0.06, metalness: 0.1 });
    const matCurtain = new THREE.MeshStandardMaterial({ color: 0xfbf9f5, transparent: true, opacity: 0.72, roughness: 0.95, side: THREE.DoubleSide });
    const matSmoked = new THREE.MeshPhysicalMaterial({ color: 0x161c24, transparent: true, opacity: 0.78, roughness: 0.10 });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.38, metalness: 0.45 });
    const matMarble = new THREE.MeshStandardMaterial({ map: this._makeMarbleTexture(), roughness: 0.18, metalness: 0.06 });
    const matSteel = new THREE.MeshStandardMaterial({ color: 0x8b95a2, roughness: 0.28, metalness: 0.72 });

    // 1. Main Ground: Crisp Procedural Architectural 3D Garden (OR optional Satellite Overlay) OR Marble Floor
    const isGarden = state.spaceType === 'garden' || Boolean(state.groundImage);
    if (isGarden) {
      // Soft architectural surrounding site base
      const sitePad = Math.max(rw, rh) * 0.45;
      const siteMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.96 });
      const siteBase = new THREE.Mesh(new THREE.BoxGeometry(rw + sitePad * 2, 0.12, rh + sitePad * 2), siteMat);
      siteBase.position.set(rw / 2, -0.10, rh / 2);
      siteBase.receiveShadow = true;
      this.sceneGroup.add(siteBase);

      if (state.showSatelliteIn3D && state.groundImage) {
        const satTex = new THREE.TextureLoader().load(state.groundImage, () => {
          if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
        });
        satTex.colorSpace = THREE.SRGBColorSpace;
        satTex.anisotropy = this.renderer ? Math.min(16, this.renderer.capabilities.getMaxAnisotropy()) : 8;
        const satFloor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.08, rh), new THREE.MeshStandardMaterial({ map: satTex, roughness: 0.94 }));
        satFloor.position.set(rw / 2, -0.04, rh / 2); satFloor.receiveShadow = true;
        this.sceneGroup.add(satFloor);
      } else if (Array.isArray(state.landPolygon) && state.landPolygon.length >= 3) {
        // Exact polygon-shaped razor-sharp procedural lawn / courtyard inside the user's real land walls!
        const shape = new THREE.Shape();
        state.landPolygon.forEach((pt, idx) => {
          if (idx === 0) shape.moveTo(pt.x, -pt.y);
          else shape.lineTo(pt.x, -pt.y);
        });
        shape.closePath();
        const geo = new THREE.ShapeGeometry(shape);
        const grassTex = this._makeGrassTexture(state.groundType || 'grass');
        grassTex.repeat.set(0.28, 0.28);
        const yard = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, side: THREE.DoubleSide }));
        yard.rotation.x = -Math.PI / 2;
        yard.position.y = 0.004;
        yard.receiveShadow = true;
        this.sceneGroup.add(yard);
      } else {
        const grassTex = this._makeGrassTexture(state.groundType || 'grass');
        const floor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.08, rh), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92 }));
        floor.position.set(rw / 2, -0.04, rh / 2); floor.receiveShadow = true;
        this.sceneGroup.add(floor);
      }
    } else {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.1, rh), matMarble);
      floor.position.set(rw / 2, -0.05, rh / 2); floor.receiveShadow = true;
      this.sceneGroup.add(floor);
    }

    if (this.showCeiling && !isGarden) {
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.2, 0.08, rh + 0.2), matWall);
      ceil.position.set(rw / 2, ch + 0.04, rh / 2);
      this.sceneGroup.add(ceil);
      const matLed = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
      const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, rh - 1.2), matLed);
      ledL.position.set(0.55, ch - 0.01, rh / 2);
      const ledR = ledL.clone(); ledR.position.x = rw - 0.55;
      const ledF = new THREE.Mesh(new THREE.BoxGeometry(rw - 1.1, 0.02, 0.045), matLed);
      ledF.position.set(rw / 2, ch - 0.01, rh - 0.6);
      this.sceneGroup.add(ledL, ledR, ledF);
    }

    // 2. ALL Walls + Crisp Baseboards (قرنیز)
    for (const wl of (state.walls || [])) {
      const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
      if (len < 0.05) continue;
      const wh = wl.height || ch, thick = wl.thickness || 0.16;
      const ang = -Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1);
      const cx = (wl.x1 + wl.x2) / 2, cz = (wl.y1 + wl.y2) / 2;

      if (wl.id === 'w-hall-right') {
        const sill = new THREE.Mesh(new THREE.BoxGeometry(len, 0.26, thick), matWall);
        sill.position.set(cx, 0.13, cz); sill.rotation.y = ang;
        const hdr = new THREE.Mesh(new THREE.BoxGeometry(len, 0.30, thick), matWall);
        hdr.position.set(cx, wh - 0.15, cz); hdr.rotation.y = ang;
        this.sceneGroup.add(sill, hdr);
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, wh, thick), matWall);
        mesh.position.set(cx, wh / 2, cz); mesh.rotation.y = ang;
        mesh.castShadow = true; mesh.receiveShadow = true;
        // Crisp baseboard trim at floor level (or stone coping cap on top for garden walls!)
        const bb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, thick + 0.025), matBaseboard);
        bb.position.set(cx, 0.045, cz); bb.rotation.y = ang;
        this.sceneGroup.add(mesh, bb);
        if (isGarden) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.08, thick + 0.08), matCreamCab);
          cap.position.set(cx, wh + 0.04, cz); cap.rotation.y = ang; cap.castShadow = true;
          this.sceneGroup.add(cap);
        }
      }
    }

    // 3. All Furniture, Rugs, Kitchen & Windows in Upgraded 3D!
    for (const it of state.items) {
      if (it.visible === false) continue;
      const grp = new THREE.Group();
      grp.position.set(it.x, 0, it.y);
      grp.rotation.y = -(it.angle || 0) * Math.PI / 180;
      grp.userData = { itemId: it.id, w: it.w, h: it.h };

      if (it.type.startsWith('zone-')) {
        const zMat = new THREE.MeshStandardMaterial({ color: it.color || '#eceae4', roughness: 0.65 });
        const slab = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.09, it.h), zMat);
        slab.position.y = -0.05; slab.receiveShadow = true;
        grp.add(slab);
      } else if (it.type === 'rug') {
        let rugTex = this._makeRugTexture(it.rugStyle);
        const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 });
        if (it.rugImage) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            const [cx, cy, cw, ch] = Array.isArray(it.rugCrop) ? it.rugCrop : [0, 0, 1, 1];
            const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
            const g = c.getContext('2d');
            g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
            g.drawImage(img, img.naturalWidth * cx, img.naturalHeight * cy, img.naturalWidth * cw, img.naturalHeight * ch, 0, 0, 768, 1024);
            const t = new THREE.CanvasTexture(c);
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = this.renderer ? Math.min(16, this.renderer.capabilities.getMaxAnisotropy()) : 8;
            rugMat.map = t;
            rugMat.needsUpdate = true;
            if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
          };
          img.src = it.rugImage;
        }
        const rug = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.02, it.h), rugMat);
        rug.position.y = 0.01; rug.receiveShadow = true;
        grp.add(rug);
      } else if (it.type === 'sofa' || it.type === 'sofa-console') {
        const horiz = it.w >= it.h;
        const bw = horiz ? it.w : it.h, bh = horiz ? it.h : it.w;
        const inner = new THREE.Group();
        if (!horiz) inner.rotation.y = Math.PI / 2;

        // Walnut plinth trim + tapered legs
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.04, 0.05, bh - 0.04), matWoodDark);
        plinth.position.y = 0.16; inner.add(plinth);
        for (const lx of [-bw / 2 + 0.1, bw / 2 - 0.1]) for (const lz of [-bh / 2 + 0.1, bh / 2 - 0.1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.015, 0.15, 10), matWoodDark);
          leg.position.set(lx, 0.075, lz); inner.add(leg);
        }
        // Plush base + seat cushions
        const seat = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.25, bh), matSofa);
        seat.position.y = 0.30; seat.castShadow = true; seat.receiveShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.44, bh * 0.23), matSofa);
        back.position.set(0, 0.58, -bh * 0.38); back.castShadow = true;
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.38, bh), matSofa);
        armL.position.set(-bw / 2 + 0.095, 0.49, 0); armL.castShadow = true;
        const armR = armL.clone(); armR.position.x = bw / 2 - 0.095;
        inner.add(seat, back, armL, armR);

        if (it.type === 'sofa-console') {
          const consBase = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.30, bh - 0.02), matSofa);
          consBase.position.set(0, 0.32, 0);
          const consTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, bh), matWood);
          consTop.position.set(0, 0.48, 0); consTop.castShadow = true;
          const book = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.18), matWall);
          book.position.set(0, 0.515, 0.04);
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), new THREE.MeshStandardMaterial({ color: 0xc9a24b, metalness: 0.7, roughness: 0.25 }));
          globe.position.set(0, 0.60, 0.04);
          inner.add(consBase, consTop, book, globe);
        }
        for (const px of [-bw * 0.32, bw * 0.32]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.12), matTerra);
          pil.position.set(px, 0.59, -bh * 0.19); pil.rotation.x = -0.22; pil.rotation.y = px < 0 ? 0.18 : -0.18; pil.castShadow = true;
          inner.add(pil);
        }
        grp.add(inner);
      } else if (it.type === 'armchair') {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.12, 0.20, it.h - 0.08), matTerra);
        seat.position.y = 0.34; seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.12, 0.44, 0.14), matTerra);
        back.position.set(0, 0.57, -it.h * 0.33); back.rotation.x = -0.18; back.castShadow = true;
        const cush = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.11), matSofa);
        cush.position.set(0, 0.57, -it.h * 0.20); cush.rotation.x = -0.18; cush.castShadow = true;
        for (const sx of [-it.w / 2 + 0.04, it.w / 2 - 0.04]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, it.h - 0.02), matWoodDark);
          arm.position.set(sx, 0.58, 0); arm.rotation.x = 0.08; arm.castShadow = true;
          const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.016, 0.58, 10), matWoodDark);
          legF.position.set(sx, 0.29, it.h / 2 - 0.06);
          const legB = legF.clone(); legB.position.z = -it.h / 2 + 0.06;
          grp.add(arm, legF, legB);
        }
        grp.add(seat, back, cush);
      } else if (it.type === 'coffee') {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.32, 32), matTerra);
        drum.position.set(-0.22, 0.16, 0.04); drum.castShadow = true;
        const drumTop = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.045, 32), matWood);
        drumTop.position.set(-0.22, 0.34, 0.04);
        const tallTop = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.045, 32), matWood);
        tallTop.position.set(0.24, 0.43, -0.04); tallTop.castShadow = true;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.022, 12, 32), matWoodDark);
        ring.rotation.x = Math.PI / 2; ring.position.set(0.24, 0.022, -0.04);
        for (const a of [0, 2.1, 4.2]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.41, 8), matWoodDark);
          post.position.set(0.24 + Math.cos(a) * 0.34, 0.215, -0.04 + Math.sin(a) * 0.34);
          grp.add(post);
        }
        // Minimalist sculptural brown ceramic vase on coffee table
        const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.075, 0.20, 16), new THREE.MeshStandardMaterial({ color: 0x4e3528, roughness: 0.4 }));
        vase.position.set(0.26, 0.55, -0.05); vase.castShadow = true;
        grp.add(drum, drumTop, tallTop, ring, vase);
      } else if (it.type === 'dining') {
        const horiz = it.w >= it.h;
        const bw = horiz ? it.w : it.h, bh = horiz ? it.h : it.w;
        const inner = new THREE.Group();
        if (!horiz) inner.rotation.y = Math.PI / 2;
        const top = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.055, bh), matWood);
        top.position.y = 0.75; top.castShadow = true; top.receiveShadow = true;
        inner.add(top);
        for (const lx of [-bw / 2 + 0.1, bw / 2 - 0.1]) for (const lz of [-bh / 2 + 0.1, bh / 2 - 0.1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.73, 10), matWoodDark);
          leg.position.set(lx, 0.365, lz); inner.add(leg);
        }
        const addChair = (cx, cz, ry) => {
          const cg = new THREE.Group(); cg.position.set(cx, 0, cz); cg.rotation.y = ry;
          const cs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.40), matCreamCab); cs.position.y = 0.45; cs.castShadow = true;
          const cb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.06), matCreamCab); cb.position.set(0, 0.66, -0.17); cb.castShadow = true;
          for (const lx of [-0.16, 0.16]) for (const lz of [-0.16, 0.16]) {
            const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.44, 8), matWoodDark);
            cl.position.set(lx, 0.22, lz); cg.add(cl);
          }
          cg.add(cs, cb); inner.add(cg);
        };
        for (const cx of [-bw * 0.32, 0, bw * 0.32]) { addChair(cx, -bh / 2 - 0.22, 0); addChair(cx, bh / 2 + 0.22, Math.PI); }
        addChair(-bw / 2 - 0.22, 0, Math.PI / 2); addChair(bw / 2 + 0.22, 0, -Math.PI / 2);
        grp.add(inner);
      } else if (it.type === 'island') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.62, 0.88, it.h - 0.02), matCreamCab);
        base.position.set(-it.w * 0.18, 0.44, 0); base.castShadow = true; base.receiveShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.055, it.h), matWood);
        top.position.set(0, 0.905, 0); top.castShadow = true;
        grp.add(base, top);
      } else if (it.type === 'stool') {
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.07, 24), matTerra); seat.position.y = 0.66; seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.05), matTerra); back.position.set(0.14, 0.78, 0); back.rotation.y = Math.PI / 2;
        for (const a of [0.7, 2.3, 3.9, 5.5]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.64, 8), matWoodDark);
          leg.position.set(Math.cos(a) * 0.14, 0.32, Math.sin(a) * 0.14); grp.add(leg);
        }
        grp.add(seat, back);
      } else if (it.type === 'tv') {
        const cons = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.30, it.h), matCreamCab); cons.position.y = 0.42; cons.castShadow = true;
        const consTop = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.04, it.h), matWood); consTop.position.y = 0.59;
        const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(Math.min(it.w * 0.74, 1.60), 0.94, 0.04), new THREE.MeshStandardMaterial({ color: 0x0f1217, roughness: 0.12, metalness: 0.35 }));
        tvScreen.position.set(0, 1.38, it.h * 0.35); tvScreen.castShadow = true;
        // Minimal decorative ceramic vases on TV console
        const v1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.24, 16), matCreamCab); v1.position.set(-it.w * 0.38, 0.73, 0);
        const v2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.18, 16), matWood); v2.position.set(it.w * 0.38, 0.70, 0);
        grp.add(cons, consTop, tvScreen, v1, v2);
      } else if (it.type === 'cabinet') {
        const low = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.88, it.h), matCreamCab); low.position.y = 0.44; low.castShadow = true;
        const cnt = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.04, it.h), matWood); cnt.position.y = 0.90;
        const mid = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.74, it.h * 0.56), matWood); mid.position.y = 1.90; mid.castShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.65, it.h * 0.85), matCreamCab); top.position.y = 2.60;
        grp.add(low, cnt, mid, top);
        // Marble backsplash + stove & sink on back kitchen wall
        if (it.id === 'cab-stove') {
          const bsp = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.65, 0.03), matMarble);
          bsp.position.set(0, 1.24, it.h / 2 - 0.02);
          const hob = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.02, 0.48), new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.15 }));
          hob.position.set(-it.w * 0.22, 0.93, 0);
          const sink = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.02, 0.46), matSteel);
          sink.position.set(it.w * 0.22, 0.93, 0);
          grp.add(bsp, hob, sink);
        } else if (it.id === 'cab-right') {
          // Dark silver side-by-side fridge inside wood frame!
          const fridge = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.04, 1.95, 0.92), matSteel);
          fridge.position.set(0.03, 0.98, 0.1); fridge.castShadow = true;
          grp.add(fridge);
        }
      } else if (it.type === 'window' || it.type === 'window-terrace') {
        const wh = it.type === 'window-terrace' ? ch - 0.30 : 1.72;
        const wy = it.type === 'window-terrace' ? wh / 2 : 0.78 + wh / 2;
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.035, wh, it.h), matGlass); glass.position.y = wy;
        const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, it.h), matFrame); fTop.position.y = wy + wh / 2;
        const fBot = fTop.clone(); fBot.position.y = wy - wh / 2;
        grp.add(glass, fTop, fBot);
        const panels = Math.max(2, Math.round(it.h / 1.45));
        for (let i = 0; i <= panels; i++) {
          const mul = new THREE.Mesh(new THREE.BoxGeometry(0.10, wh, 0.05), matFrame);
          mul.position.set(0, wy, -it.h / 2 + (it.h / panels) * i); grp.add(mul);
        }
        // Soft sheer white linen curtains framing each end of the window!
        for (const cz of [-it.h / 2 + 0.22, it.h / 2 - 0.22]) {
          const curt = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, ch - 0.1, 12), matCurtain);
          curt.position.set(-0.14, (ch - 0.1) / 2, cz);
          grp.add(curt);
        }
      } else if (it.type === 'door') {
        const leaf = Math.max(it.w, it.h, 0.75);
        const doorH = 2.15;
        const matDoorFrame = new THREE.MeshStandardMaterial({ color: 0xe6e1d8, roughness: 0.6 });
        const matDoorLeaf = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.45 });
        const matHandle = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.3, metalness: 0.7 });
        // Doorway frame posts + lintel
        const postL = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH + 0.04, 0.18), matDoorFrame);
        postL.position.set(-leaf / 2 - 0.03, (doorH + 0.04) / 2, 0);
        const postR = postL.clone(); postR.position.x = leaf / 2 + 0.03;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(leaf + 0.12, 0.06, 0.18), matDoorFrame);
        lintel.position.set(0, doorH + 0.03, 0);
        grp.add(postL, postR, lintel);

        // Hinged pivot group for interactive open/close
        const doorPivot = new THREE.Group();
        doorPivot.position.set(-leaf / 2, 0, 0);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(leaf, doorH, 0.045), matDoorLeaf);
        panel.position.set(leaf / 2, doorH / 2, 0); panel.castShadow = true; panel.receiveShadow = true;
        // Subtle architectural vertical groove accent
        const trim = new THREE.Mesh(new THREE.BoxGeometry(leaf * 0.72, doorH * 0.82, 0.052), new THREE.MeshStandardMaterial({ color: 0xede9e0, roughness: 0.5 }));
        trim.position.set(leaf / 2, doorH / 2, 0);
        // Lever handles on both sides
        const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.03), matHandle);
        h1.position.set(leaf - 0.11, 1.02, 0.045);
        const h2 = h1.clone(); h2.position.z = -0.045;
        doorPivot.add(panel, trim, h1, h2);
        if (this.doorStates.get(it.id)) doorPivot.rotation.y = Math.PI * 0.44;
        grp.add(doorPivot);
        grp.userData.isDoor = true;
        grp.userData.doorKind = 'swing';
        grp.userData.doorPivot = doorPivot;
        grp.userData.doorName = it.name;
      } else if (it.type === 'glass-door') {
        if (it.id === 'entry-door') {
          // Dark anthracite armored apartment entrance door (matches real apartment photo!)
          const leaf = Math.max(it.w, it.h, 1.0);
          const doorH = 2.22;
          const matArmor = new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.48, metalness: 0.25 });
          const postL = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH + 0.06, 0.22), matFrame);
          postL.position.set(-leaf / 2 - 0.04, (doorH + 0.06) / 2, 0);
          const postR = postL.clone(); postR.position.x = leaf / 2 + 0.04;
          const lintel = new THREE.Mesh(new THREE.BoxGeometry(leaf + 0.16, 0.08, 0.22), matFrame);
          lintel.position.set(0, doorH + 0.04, 0);
          grp.add(postL, postR, lintel);

          const doorPivot = new THREE.Group();
          doorPivot.position.set(-leaf / 2, 0, 0);
          const slab = new THREE.Mesh(new THREE.BoxGeometry(leaf, doorH, 0.07), matArmor);
          slab.position.set(leaf / 2, doorH / 2, 0); slab.castShadow = true; slab.receiveShadow = true;
          const barF = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.65, 10), matSteel);
          barF.position.set(leaf - 0.14, 1.15, 0.065);
          const barB = barF.clone(); barB.position.z = -0.065;
          doorPivot.add(slab, barF, barB);
          if (this.doorStates.get(it.id)) doorPivot.rotation.y = Math.PI * 0.42;
          grp.add(doorPivot);
          grp.userData.isDoor = true;
          grp.userData.doorKind = 'swing';
          grp.userData.doorPivot = doorPivot;
          grp.userData.doorName = it.name;
        } else {
          // Smoked-glass sliding door (Dirty Kitchen مطبخ & Master Bath)
          const horiz = it.w > it.h;
          const span = Math.max(it.w, it.h, 0.8);
          const doorH = 2.28;
          const inner = new THREE.Group();
          if (horiz) inner.rotation.y = Math.PI / 2;
          // Top matte-black aluminum sliding rail
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, span * 1.95), matFrame);
          rail.position.set(0, doorH + 0.035, -span * 0.42);
          inner.add(rail);
          // Sliding smoked-glass leaf
          const doorPanel = new THREE.Group();
          const glass = new THREE.Mesh(new THREE.BoxGeometry(0.035, doorH, span), matSmoked);
          glass.position.y = doorH / 2;
          const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, span), matFrame); fTop.position.y = doorH - 0.025;
          const fBot = fTop.clone(); fBot.position.y = 0.025;
          const fL = new THREE.Mesh(new THREE.BoxGeometry(0.05, doorH, 0.05), matFrame); fL.position.set(0, doorH / 2, -span / 2 + 0.025);
          const fR = fL.clone(); fR.position.z = span / 2 - 0.025;
          const pull = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.025), matFrame);
          pull.position.set(0, 1.12, span / 2 - 0.12);
          doorPanel.add(glass, fTop, fBot, fL, fR, pull);
          const slideDist = span * 0.85;
          if (this.doorStates.get(it.id)) doorPanel.position.z = -slideDist;
          inner.add(doorPanel);
          grp.add(inner);
          grp.userData.isDoor = true;
          grp.userData.doorKind = 'slide';
          grp.userData.doorPanel = doorPanel;
          grp.userData.slideDist = slideDist;
          grp.userData.doorName = it.name;
        }
      } else if (it.type === 'glass-wall') {
        // Full-height architectural smoked-glass partition (e.g. Master Bathroom enclosure)
        const glassH = ch - 0.06;
        const gMesh = new THREE.Mesh(new THREE.BoxGeometry(it.w, glassH, it.h), matSmoked);
        gMesh.position.y = glassH / 2;
        const rTop = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.015, 0.055, it.h + 0.015), matFrame); rTop.position.y = glassH;
        const rBot = rTop.clone(); rBot.position.y = 0.025;
        grp.add(gMesh, rTop, rBot);
        if (it.h >= it.w) {
          const m1 = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.015, glassH, 0.045), matFrame); m1.position.set(0, glassH / 2, -it.h / 2);
          const m2 = m1.clone(); m2.position.z = it.h / 2;
          grp.add(m1, m2);
        } else {
          const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.045, glassH, it.h + 0.015), matFrame); m1.position.set(-it.w / 2, glassH / 2, 0);
          const m2 = m1.clone(); m2.position.x = it.w / 2;
          grp.add(m1, m2);
        }
      } else if (it.type === 'plant') {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.38, 20), matCreamCab); pot.position.y = 0.19; pot.castShadow = true;
        const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), new THREE.MeshStandardMaterial({ color: 0x3f6e4e, roughness: 0.85 }));
        foliage.position.y = 0.68; foliage.scale.set(1, 1.38, 1); foliage.castShadow = true;
        grp.add(pot, foliage);
      } else if (it.type === 'column') {
        const col = new THREE.Mesh(new THREE.BoxGeometry(it.w, ch, it.h), matWall); col.position.y = ch / 2; col.castShadow = true; grp.add(col);
      } else if (it.type === 'bed') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.28, it.h), matWood); base.position.y = 0.14; base.castShadow = true;
        const mattress = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.08, 0.24, it.h - 0.08), matSofa); mattress.position.y = 0.38; mattress.castShadow = true;
        const duvet = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.04, 0.26, it.h * 0.62), new THREE.MeshStandardMaterial({ color: 0xd9cfc2, roughness: 0.88 }));
        duvet.position.set(0, 0.39, it.h * 0.17); duvet.castShadow = true;
        const head = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.04, 1.08, 0.10), matWoodDark); head.position.set(0, 0.54, -it.h / 2 + 0.05); head.castShadow = true;
        const pil1 = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.38, 0.14, 0.36), matCreamCab); pil1.position.set(-it.w * 0.23, 0.54, -it.h / 2 + 0.32);
        const pil2 = pil1.clone(); pil2.position.x = it.w * 0.23;
        grp.add(base, mattress, duvet, head, pil1, pil2);
      } else if (it.type === 'pool') {
        // Travertine stone coping deck + recessed deep turquoise tiled water + shimmer
        const rim = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.35, 0.12, it.h + 0.35), matCreamCab);
        rim.position.y = 0.06; rim.receiveShadow = true; rim.castShadow = true;
        const basin = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.4, it.w - 0.15), 0.13, Math.max(0.4, it.h - 0.15)), new THREE.MeshStandardMaterial({ color: 0x0c7499, roughness: 0.4 }));
        basin.position.y = 0.065;
        const water = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.35, it.w - 0.22), 0.145, Math.max(0.35, it.h - 0.22)),
          new THREE.MeshPhysicalMaterial({ color: 0x26c6f0, roughness: 0.05, metalness: 0.12, clearcoat: 1.0, transparent: true, opacity: 0.86 })
        );
        water.position.y = 0.072;
        grp.add(rim, basin, water);
      } else if (it.type === 'gazebo') {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.18, it.h), matWood); deck.position.y = 0.09; deck.receiveShadow = true; deck.castShadow = true;
        grp.add(deck);
        for (const px of [-it.w / 2 + 0.18, it.w / 2 - 0.18]) {
          for (const pz of [-it.h / 2 + 0.18, it.h / 2 - 0.18]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.55, 0.15), matWoodDark);
            post.position.set(px, 1.36, pz); post.castShadow = true; grp.add(post);
          }
        }
        const fascia = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.25, 0.16, it.h + 0.25), matWoodDark);
        fascia.position.y = 2.66; fascia.castShadow = true;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(it.w, it.h) * 0.78, 1.1, 4), matWoodDark);
        roof.rotation.y = Math.PI / 4; roof.position.y = 3.25; roof.castShadow = true;
        grp.add(fascia, roof);
      } else if (it.type === 'tree') {
        const r = Math.min(it.w, it.h) * 0.44;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.13, r * 0.22, 1.9, 10), matWoodDark);
        trunk.position.y = 0.95; trunk.castShadow = true;
        const matLeaf1 = new THREE.MeshStandardMaterial({ color: 0x2b683e, roughness: 0.86 });
        const matLeaf2 = new THREE.MeshStandardMaterial({ color: 0x3c8452, roughness: 0.86 });
        const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.95, 1), matLeaf1);
        c1.position.set(0, 2.35, 0); c1.scale.set(1.05, 0.88, 1.05); c1.castShadow = true;
        const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.72, 1), matLeaf2);
        c2.position.set(r * 0.28, 2.95, -r * 0.18); c2.castShadow = true;
        const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.65, 1), matLeaf2);
        c3.position.set(-r * 0.30, 2.65, r * 0.24); c3.castShadow = true;
        grp.add(trunk, c1, c2, c3);
      } else if (it.type === 'villa') {
        // Modern minimalist Iranian garden villa: plinth deck + crisp plaster + dark-frame glass facade + cantilevered wood roof
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.9, 0.22, it.h + 1.2), matCreamCab);
        plinth.position.set(0, 0.11, 0.3); plinth.receiveShadow = true; plinth.castShadow = true;
        const body = new THREE.Mesh(new THREE.BoxGeometry(it.w, 3.4, it.h), matWall);
        body.position.y = 1.92; body.castShadow = true; body.receiveShadow = true;
        const fascia = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.7, 0.28, it.h + 0.9), matWoodDark);
        fascia.position.set(0, 3.74, 0.15); fascia.castShadow = true;
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.72, 2.45, 0.12), matFrame);
        winFrame.position.set(0, 1.55, it.h / 2 + 0.02);
        const winGlass = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.68, 2.30, 0.14), matSmoked);
        winGlass.position.set(0, 1.55, it.h / 2 + 0.03);
        const woodAccent = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.20, 3.2, 0.12), matWood);
        woodAccent.position.set(-it.w * 0.38, 1.9, it.h / 2 + 0.02);
        grp.add(plinth, body, fascia, winFrame, winGlass, woodAccent);
      } else if (it.type === 'path') {
        const paver = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.06, it.h), new THREE.MeshStandardMaterial({ color: 0xcfc7b8, roughness: 0.85 }));
        paver.position.y = 0.03; paver.receiveShadow = true;
        grp.add(paver);
      } else if (it.type !== 'label' && it.type !== 'door') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.75, it.h), new THREE.MeshStandardMaterial({ color: it.color || '#c8b8a2', roughness: 0.7 }));
        box.position.y = 0.375; box.castShadow = true; grp.add(box);
      }

      if (!it.type.startsWith('zone-') && !it.type.startsWith('window')) this.itemGroups.set(it.id, grp);
      this.sceneGroup.add(grp);
    }
    this._updateSelectionRing();
    this.requestRender(500);
  }
}
