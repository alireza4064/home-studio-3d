// Real-Time 3D WebGL Architectural Viewer & Interactive Walkthrough (Three.js)
// Features:
// - Lazy-loaded Three.js (never blocks 2D startup)
// - True angle rotation synced 100% with 2D for EVERY item (including armchairs, sofas, rugs, tables)
// - Tap/Click Raycast selection right inside 3D with glowing selection ring!
// - Easy First-Person Walk Mode (touch swipe to look around + smooth walk controls + WASD/Arrows)
// - Orbit / Eye-Level / Top camera presets + 3D Snapshot capture for Real AI Render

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
      THREE = tMod;
      OrbitControls = oMod.OrbitControls;
      return true;
    } catch (e) {
      console.warn('Three.js load failed:', tUrl, e);
    }
  }
  return false;
}

export class Viewer3D {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.cb = callbacks; // { onSelectItem }
    this.initialized = false;
    this.showCeiling = false;
    this.walkMode = false;
    this.selectedId = null;

    this.sceneGroup = null;
    this.itemGroups = new Map();
    this.selRing = null;
    this.animId = null;

    // Walk mode state
    this.walkYaw = 0; // radians (0 = looking toward +Z / TV wall)
    this.walkPitch = -0.06;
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
    this.scene.background = new THREE.Color(0xeeede9);

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.08, 100);
    this.camera.position.set(2.5, 10.5, 15.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 1.0;
    this.controls.maxDistance = 30;
    this.controls.target.set(2.5, 0.8, 6.0);

    // Warm Natural Architectural Lighting
    const hemi = new THREE.HemisphereLight(0xfffaf2, 0xd8d4cc, 1.0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4e0, 1.35);
    sun.position.set(12, 14, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 14;
    sun.shadow.camera.bottom = -14;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xeef4ff, 0.5);
    fill.position.set(-8, 7, 10);
    this.scene.add(fill);

    this.sceneGroup = new THREE.Group();
    this.scene.add(this.sceneGroup);

    this.raycaster = new THREE.Raycaster();
    this._bindInteractions();

    let lastT = performance.now();
    const animate = now => {
      this.animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;

      if (this.walkMode) {
        this._stepWalk(dt);
      } else {
        this.controls.update();
      }
      this.renderer.render(this.scene, this.camera);
    };
    animate(performance.now());
    return true;
  }

  _bindInteractions() {
    const dom = this.renderer.domElement;

    // Pointer down: track tap-to-select OR walk look-around
    dom.addEventListener('pointerdown', e => {
      this._tapStart = { x: e.clientX, y: e.clientY, t: Date.now() };
      if (this.walkMode) {
        dom.setPointerCapture(e.pointerId);
        this._lookDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.walkYaw, pitch: this.walkPitch };
      }
    });

    dom.addEventListener('pointermove', e => {
      if (this.walkMode && this._lookDrag && this._lookDrag.id === e.pointerId) {
        const dx = e.clientX - this._lookDrag.x;
        const dy = e.clientY - this._lookDrag.y;
        this.walkYaw = this._lookDrag.yaw + dx * 0.0055;
        this.walkPitch = Math.max(-0.65, Math.min(0.65, this._lookDrag.pitch + dy * 0.0045));
        this._applyWalkCameraLook();
      }
    });

    dom.addEventListener('pointerup', e => {
      if (this._lookDrag && this._lookDrag.id === e.pointerId) this._lookDrag = null;
      if (this._tapStart) {
        const dist = Math.hypot(e.clientX - this._tapStart.x, e.clientY - this._tapStart.y);
        const dt = Date.now() - this._tapStart.t;
        if (dist < 10 && dt < 350) {
          this._raycastSelect(e.clientX, e.clientY);
        }
        this._tapStart = null;
      }
    });

    // Keyboard WASD / Arrows for Walk Mode on desktop
    window.addEventListener('keydown', e => {
      if (!this.walkMode) return;
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.walkKeys.fwd = true;
      if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.walkKeys.back = true;
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.walkKeys.left = true;
      if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.walkKeys.right = true;
    });
    window.addEventListener('keyup', e => {
      if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.walkKeys.fwd = false;
      if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.walkKeys.back = false;
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.walkKeys.left = false;
      if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.walkKeys.right = false;
    });
  }

  _raycastSelect(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = [...this.itemGroups.values()];
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      let obj = hits[0].object;
      while (obj && !obj.userData?.itemId) obj = obj.parent;
      if (obj?.userData?.itemId) {
        this.setSelectedId(obj.userData.itemId);
        this.cb.onSelectItem?.(obj.userData.itemId);
        return;
      }
    }
    this.setSelectedId(null);
    this.cb.onSelectItem?.(null);
  }

  setSelectedId(id) {
    this.selectedId = id;
    this._updateSelectionRing();
  }

  _updateSelectionRing() {
    if (!this.initialized) return;
    if (this.selRing) {
      this.sceneGroup.remove(this.selRing);
      this.selRing.geometry.dispose();
      this.selRing.material.dispose();
      this.selRing = null;
    }
    if (!this.selectedId || !this.itemGroups.has(this.selectedId)) return;
    const grp = this.itemGroups.get(this.selectedId);
    const { w = 1, h = 1 } = grp.userData;
    const pad = 0.14;
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + pad, 0.04, h + pad));
    const mat = new THREE.LineBasicMaterial({ color: 0xd95d39 });
    this.selRing = new THREE.LineSegments(geo, mat);
    this.selRing.position.set(grp.position.x, 0.04, grp.position.z);
    this.selRing.rotation.y = grp.rotation.y;
    this.sceneGroup.add(this.selRing);
  }

  setWalkMode(enabled, state) {
    this.walkMode = enabled;
    if (!this.initialized) return;
    this.controls.enabled = !enabled;
    if (enabled && state) {
      const rw = state.room.w;
      this.camera.position.set(rw * 0.5, 1.60, 2.2);
      this.walkYaw = 0; // looking toward +Z (TV wall)
      this.walkPitch = -0.06;
      this._applyWalkCameraLook();
    }
  }

  setWalkInput(dir, active) {
    if (dir in this.walkKeys) this.walkKeys[dir] = active;
  }

  _applyWalkCameraLook() {
    const dir = new THREE.Vector3(
      Math.sin(this.walkYaw) * Math.cos(this.walkPitch),
      Math.sin(this.walkPitch),
      Math.cos(this.walkYaw) * Math.cos(this.walkPitch)
    );
    this.camera.lookAt(this.camera.position.clone().add(dir));
  }

  _stepWalk(dt) {
    const speed = 2.6 * dt;
    const fwd = new THREE.Vector3(Math.sin(this.walkYaw), 0, Math.cos(this.walkYaw));
    const right = new THREE.Vector3(-Math.cos(this.walkYaw), 0, Math.sin(this.walkYaw));
    if (this.walkKeys.fwd) this.camera.position.addScaledVector(fwd, speed);
    if (this.walkKeys.back) this.camera.position.addScaledVector(fwd, -speed);
    if (this.walkKeys.right) this.camera.position.addScaledVector(right, speed);
    if (this.walkKeys.left) this.camera.position.addScaledVector(right, -speed);
    this.camera.position.y = 1.60;
    this._applyWalkCameraLook();
  }

  resize() {
    if (!this.initialized) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (w < 2 || h < 2) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setDark(isDark) {
    if (!this.initialized) return;
    this.scene.background = new THREE.Color(isDark ? 0x0e1116 : 0xeeede9);
  }

  setCeilingVisible(vis, state) {
    this.showCeiling = vis;
    if (state) this.rebuild(state);
  }

  setCameraPreset(preset, state) {
    if (!this.initialized) return;
    this.walkMode = false;
    this.controls.enabled = true;
    const rw = state.room.w, rh = state.room.h;
    if (preset === 'orbit') {
      this.camera.position.set(rw * 0.5 - 4.5, 10.5, rh + 6.5);
      this.controls.target.set(rw * 0.4, 0.8, rh * 0.55);
    } else if (preset === 'eye-dining') {
      this.camera.position.set(rw * 0.5, 1.62, 1.5);
      this.controls.target.set(rw * 0.45, 1.15, rh - 1.0);
    } else if (preset === 'eye-tv') {
      this.camera.position.set(rw * 0.5, 1.62, rh - 1.2);
      this.controls.target.set(rw * 0.5, 1.1, 2.0);
    } else if (preset === 'top') {
      this.camera.position.set(rw * 0.45, 16.5, rh * 0.55 + 0.01);
      this.controls.target.set(rw * 0.45, 0, rh * 0.55);
    }
    this.controls.update();
  }

  captureSnapshot() {
    if (!this.initialized) return null;
    const hadRing = !!this.selRing;
    if (this.selRing) this.selRing.visible = false;
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.9);
    if (hadRing && this.selRing) this.selRing.visible = true;
    return url;
  }

  _makeMarbleTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#e5e7ea'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      g.beginPath(); g.moveTo(0, i * 85 + 20);
      g.bezierCurveTo(170, i * 85 + 60, 340, i * 85 - 20, 512, i * 85 + 30); g.stroke();
    }
    g.strokeStyle = 'rgba(130,140,150,0.22)'; g.lineWidth = 2;
    g.strokeRect(1, 1, 510, 510);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 11);
    return tex;
  }

  _makeRugTexture(rugStyle) {
    const styles = {
      'vintage-sage':  { bg: '#ebe4d4', border: '#6b8270', motif: '#5f7a68', accent: '#c86a46' },
      'sultan-terra':  { bg: '#f0e7d6', border: '#b85d38', motif: '#c85a32', accent: '#547369' },
      'ivory-minimal': { bg: '#f4f0e6', border: '#c5baa7', motif: '#b8ad9b', accent: '#d2c8b8' },
      'sage-modern':   { bg: '#d6dfd7', border: '#6c8571', motif: '#56705c', accent: '#c8734d' },
      'warm-greige':   { bg: '#dfd9cf', border: '#8f8476', motif: '#7d7366', accent: '#b86c4b' }
    };
    const st = styles[rugStyle] || styles['vintage-sage'];
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = st.bg; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = st.border; g.lineWidth = 10; g.globalAlpha = 0.45;
    g.strokeRect(24, 24, 464, 464);
    g.lineWidth = 4; g.strokeRect(42, 42, 428, 428);
    g.globalAlpha = 0.36;
    for (let r = 0; r < 5; r++) {
      for (let col = 0; col < 4; col++) {
        const mx = 96 + col * 106, my = 90 + r * 82;
        g.fillStyle = (r + col) % 2 === 0 ? st.motif : st.accent;
        g.beginPath();
        g.moveTo(mx, my - 24); g.lineTo(mx + 14, my); g.lineTo(mx, my + 24); g.lineTo(mx - 14, my);
        g.closePath(); g.fill();
      }
    }
    return new THREE.CanvasTexture(c);
  }

  _clearGroup() {
    this.itemGroups.clear();
    this.selRing = null;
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

    const matWall = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.88 });
    const matWood = new THREE.MeshStandardMaterial({ color: 0x9c663d, roughness: 0.55 });
    const matWoodDark = new THREE.MeshStandardMaterial({ color: 0x7a4c2a, roughness: 0.5 });
    const matCreamCab = new THREE.MeshStandardMaterial({ color: 0xded5c5, roughness: 0.65 });
    const matSofa = new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.9 });
    const matTerra = new THREE.MeshStandardMaterial({ color: 0xc95b35, roughness: 0.85 });
    const matGlass = new THREE.MeshPhysicalMaterial({ color: 0xd9f0ff, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.1 });
    const matSmoked = new THREE.MeshPhysicalMaterial({ color: 0x1a2029, transparent: true, opacity: 0.72, roughness: 0.12 });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x30363d, roughness: 0.4, metalness: 0.4 });
    const matMarble = new THREE.MeshStandardMaterial({ map: this._makeMarbleTexture(), roughness: 0.25, metalness: 0.05 });

    // 1. Main Hall Floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.1, rh), matMarble);
    floor.position.set(rw / 2, -0.05, rh / 2);
    floor.receiveShadow = true;
    this.sceneGroup.add(floor);

    if (this.showCeiling) {
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.2, 0.08, rh + 0.2), matWall);
      ceil.position.set(rw / 2, ch + 0.04, rh / 2);
      this.sceneGroup.add(ceil);
      const matLed = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
      const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, rh - 1.2), matLed);
      ledL.position.set(0.55, ch - 0.01, rh / 2);
      const ledR = ledL.clone(); ledR.position.x = rw - 0.55;
      this.sceneGroup.add(ledL, ledR);
    }

    // 2. ALL Walls directly from state.walls[]
    for (const wl of (state.walls || [])) {
      const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
      if (len < 0.05) continue;
      const wh = wl.height || ch;
      if (wl.id === 'w-hall-right') {
        const sill = new THREE.Mesh(new THREE.BoxGeometry(len, 0.28, wl.thickness || 0.18), matWall);
        sill.position.set((wl.x1 + wl.x2) / 2, 0.14, (wl.y1 + wl.y2) / 2);
        sill.rotation.y = -Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1);
        const hdr = new THREE.Mesh(new THREE.BoxGeometry(len, 0.32, wl.thickness || 0.18), matWall);
        hdr.position.set((wl.x1 + wl.x2) / 2, wh - 0.16, (wl.y1 + wl.y2) / 2);
        hdr.rotation.y = sill.rotation.y;
        this.sceneGroup.add(sill, hdr);
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, wh, wl.thickness || 0.16), matWall);
        mesh.position.set((wl.x1 + wl.x2) / 2, wh / 2, (wl.y1 + wl.y2) / 2);
        mesh.rotation.y = -Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1);
        mesh.castShadow = true; mesh.receiveShadow = true;
        this.sceneGroup.add(mesh);
      }
    }

    // 3. All Items in 3D with TRUE rotation synced with 2D!
    for (const it of state.items) {
      if (it.visible === false) continue;
      const grp = new THREE.Group();
      grp.position.set(it.x, 0, it.y);
      // 2D canvas rotates clockwise for +angle; Three.js Y-rotation is CCW -> negate angle!
      grp.rotation.y = -(it.angle || 0) * Math.PI / 180;
      grp.userData = { itemId: it.id, w: it.w, h: it.h };

      if (it.type.startsWith('zone-')) {
        const zMat = new THREE.MeshStandardMaterial({ color: it.color || '#eceae4', roughness: 0.7 });
        const slab = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.09, it.h), zMat);
        slab.position.y = -0.05; slab.receiveShadow = true;
        grp.add(slab);
      } else if (it.type === 'rug') {
        const rugMat = new THREE.MeshStandardMaterial({ map: this._makeRugTexture(it.rugStyle), roughness: 0.95 });
        const rug = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.018, it.h), rugMat);
        rug.position.y = 0.01; rug.receiveShadow = true;
        grp.add(rug);
      } else if (it.type === 'sofa' || it.type === 'sofa-console') {
        const horiz = it.w >= it.h;
        const bw = horiz ? it.w : it.h, bh = horiz ? it.h : it.w;
        const inner = new THREE.Group();
        if (!horiz) inner.rotation.y = Math.PI / 2;

        const seat = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.30, bh), matSofa);
        seat.position.y = 0.28; seat.castShadow = true; seat.receiveShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.42, bh * 0.24), matSofa);
        back.position.set(0, 0.56, -bh * 0.38); back.castShadow = true;
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, bh), matSofa);
        armL.position.set(-bw / 2 + 0.09, 0.48, 0); armL.castShadow = true;
        const armR = armL.clone(); armR.position.x = bw / 2 - 0.09;
        inner.add(seat, back, armL, armR);

        for (const lx of [-bw / 2 + 0.1, bw / 2 - 0.1]) {
          for (const lz of [-bh / 2 + 0.1, bh / 2 - 0.1]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.15, 8), matWoodDark);
            leg.position.set(lx, 0.075, lz); inner.add(leg);
          }
        }
        if (it.type === 'sofa-console') {
          const cons = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.06, bh - 0.04), matWood);
          cons.position.set(0, 0.45, 0); cons.castShadow = true; inner.add(cons);
        }
        for (const px of [-bw * 0.32, bw * 0.32]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.12), matTerra);
          pil.position.set(px, 0.58, -bh * 0.18); pil.rotation.x = -0.2; pil.castShadow = true;
          inner.add(pil);
        }
        grp.add(inner);
      } else if (it.type === 'armchair') {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.12, 0.22, it.h - 0.08), matTerra);
        seat.position.y = 0.34; seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.12, 0.42, 0.14), matTerra);
        back.position.set(0, 0.56, -it.h * 0.34); back.rotation.x = -0.15; back.castShadow = true;
        const cush = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.10), matSofa);
        cush.position.set(0, 0.56, -it.h * 0.22); cush.rotation.x = -0.15;
        for (const sx of [-it.w / 2 + 0.04, it.w / 2 - 0.04]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, it.h - 0.04), matWoodDark);
          arm.position.set(sx, 0.56, 0); arm.castShadow = true;
          const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.56, 8), matWoodDark);
          legF.position.set(sx, 0.28, it.h / 2 - 0.06);
          const legB = legF.clone(); legB.position.z = -it.h / 2 + 0.06;
          grp.add(arm, legF, legB);
        }
        grp.add(seat, back, cush);
      } else if (it.type === 'coffee') {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.32, 28), matTerra);
        drum.position.set(-0.22, 0.16, 0.04); drum.castShadow = true;
        const drumTop = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.04, 28), matWood);
        drumTop.position.set(-0.22, 0.34, 0.04);
        const tallTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 28), matWood);
        tallTop.position.set(0.24, 0.42, -0.04); tallTop.castShadow = true;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.02, 10, 28), matWoodDark);
        ring.rotation.x = Math.PI / 2; ring.position.set(0.24, 0.02, -0.04);
        for (const a of [0, 2.1, 4.2]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.40, 8), matWoodDark);
          post.position.set(0.24 + Math.cos(a) * 0.33, 0.21, -0.04 + Math.sin(a) * 0.33);
          grp.add(post);
        }
        grp.add(drum, drumTop, tallTop, ring);
      } else if (it.type === 'dining') {
        const horiz = it.w >= it.h;
        const bw = horiz ? it.w : it.h, bh = horiz ? it.h : it.w;
        const inner = new THREE.Group();
        if (!horiz) inner.rotation.y = Math.PI / 2;
        const top = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.055, bh), matWood);
        top.position.y = 0.75; top.castShadow = true; top.receiveShadow = true;
        inner.add(top);
        for (const lx of [-bw / 2 + 0.1, bw / 2 - 0.1]) {
          for (const lz of [-bh / 2 + 0.1, bh / 2 - 0.1]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.73, 0.06), matWoodDark);
            leg.position.set(lx, 0.365, lz); inner.add(leg);
          }
        }
        const addChair = (cx, cz, ry) => {
          const cg = new THREE.Group(); cg.position.set(cx, 0, cz); cg.rotation.y = ry;
          const cs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.40), matCreamCab); cs.position.y = 0.45; cs.castShadow = true;
          const cb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.06), matCreamCab); cb.position.set(0, 0.66, -0.17); cb.castShadow = true;
          cg.add(cs, cb); inner.add(cg);
        };
        for (const cx of [-bw * 0.32, 0, bw * 0.32]) { addChair(cx, -bh / 2 - 0.22, 0); addChair(cx, bh / 2 + 0.22, Math.PI); }
        addChair(-bw / 2 - 0.22, 0, Math.PI / 2); addChair(bw / 2 + 0.22, 0, -Math.PI / 2);
        grp.add(inner);
      } else if (it.type === 'island') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.65, 0.88, it.h - 0.02), matCreamCab);
        base.position.set(-it.w * 0.17, 0.44, 0); base.castShadow = true; base.receiveShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.055, it.h), matWood);
        top.position.set(0, 0.905, 0); top.castShadow = true;
        grp.add(base, top);
      } else if (it.type === 'stool') {
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.07, 20), matTerra); seat.position.y = 0.66; seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.05), matTerra); back.position.set(0.14, 0.78, 0); back.rotation.y = Math.PI / 2;
        for (const a of [0.7, 2.3, 3.9, 5.5]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.64, 8), matWoodDark);
          leg.position.set(Math.cos(a) * 0.14, 0.32, Math.sin(a) * 0.14); grp.add(leg);
        }
        grp.add(seat, back);
      } else if (it.type === 'tv') {
        const cons = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.32, it.h), matCreamCab); cons.position.y = 0.42; cons.castShadow = true;
        const consTop = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.04, it.h), matWood); consTop.position.y = 0.59;
        const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(Math.min(it.w * 0.72, 1.55), 0.92, 0.045), new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.15, metalness: 0.3 }));
        tvScreen.position.set(0, 1.38, it.h * 0.35); tvScreen.castShadow = true;
        grp.add(cons, consTop, tvScreen);
      } else if (it.type === 'cabinet') {
        const low = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.88, it.h), matCreamCab); low.position.y = 0.44; low.castShadow = true;
        const cnt = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.04, it.h), matWood); cnt.position.y = 0.90;
        const mid = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.72, it.h * 0.58), matWood); mid.position.y = 1.88; mid.castShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.65, it.h * 0.85), matCreamCab); top.position.y = 2.58;
        grp.add(low, cnt, mid, top);
      } else if (it.type === 'window' || it.type === 'window-terrace') {
        const wh = it.type === 'window-terrace' ? ch - 0.35 : 1.7;
        const wy = it.type === 'window-terrace' ? wh / 2 : 0.75 + wh / 2;
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.04, wh, it.h), matGlass); glass.position.y = wy;
        const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, it.h), matFrame); fTop.position.y = wy + wh / 2;
        const fBot = fTop.clone(); fBot.position.y = wy - wh / 2;
        grp.add(glass, fTop, fBot);
        const panels = Math.max(2, Math.round(it.h / 1.4));
        for (let i = 0; i <= panels; i++) {
          const mul = new THREE.Mesh(new THREE.BoxGeometry(0.10, wh, 0.05), matFrame);
          mul.position.set(0, wy, -it.h / 2 + (it.h / panels) * i); grp.add(mul);
        }
      } else if (it.type === 'glass-door') {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.25, it.h), matSmoked); door.position.y = 1.125; grp.add(door);
      } else if (it.type === 'plant') {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.38, 16), matCreamCab); pot.position.y = 0.19; pot.castShadow = true;
        const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), new THREE.MeshStandardMaterial({ color: 0x457554, roughness: 0.85 }));
        foliage.position.y = 0.65; foliage.scale.set(1, 1.35, 1); foliage.castShadow = true;
        grp.add(pot, foliage);
      } else if (it.type === 'column') {
        const col = new THREE.Mesh(new THREE.BoxGeometry(it.w, ch, it.h), matWall); col.position.y = ch / 2; col.castShadow = true; grp.add(col);
      } else if (it.type === 'bed') {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.45, it.h), matSofa); frame.position.y = 0.225; frame.castShadow = true;
        const head = new THREE.Mesh(new THREE.BoxGeometry(it.w, 1.0, 0.12), matWood); head.position.set(0, 0.5, -it.h / 2 + 0.06);
        grp.add(frame, head);
      } else if (it.type !== 'label' && it.type !== 'door') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.75, it.h), new THREE.MeshStandardMaterial({ color: it.color || '#c8b8a2', roughness: 0.7 }));
        box.position.y = 0.375; box.castShadow = true; grp.add(box);
      }

      if (!it.type.startsWith('zone-') && !it.type.startsWith('window')) {
        this.itemGroups.set(it.id, grp);
      }
      this.sceneGroup.add(grp);
    }
    this._updateSelectionRing();
  }
}
