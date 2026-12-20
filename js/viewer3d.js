// Real-Time 3D WebGL Architectural Viewer (Three.js — lazy-loaded so 2D never blocks)
// Syncs live with the 2D floor plan state (walls, rooms, windows, furniture, rugs)
// Supports Orbit/Touch controls, Eye-Level Walkthrough presets, and 3D Snapshot capture for AI Real Render.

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
      console.warn('Three.js load attempt failed:', tUrl, e);
    }
  }
  return false;
}

export class Viewer3D {
  constructor(container) {
    this.container = container;
    this.initialized = false;
    this.showCeiling = false;
    this.sceneGroup = null;
    this.animId = null;
  }

  async init() {
    if (this.initialized) return true;
    const loaded = await loadThree();
    if (!loaded) return false;
    this.initialized = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeae7e0);

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 100);
    this.camera.position.set(2.5, 11.5, 14.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 30;
    this.controls.target.set(2.5, 0.8, 6.0);

    // Warm Architectural Lighting
    const hemi = new THREE.HemisphereLight(0xfffaf2, 0xd8d4cc, 0.95);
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

    const fill = new THREE.DirectionalLight(0xeef4ff, 0.45);
    fill.position.set(-8, 7, 10);
    this.scene.add(fill);

    this.sceneGroup = new THREE.Group();
    this.scene.add(this.sceneGroup);

    const animate = () => {
      this.animId = requestAnimationFrame(animate);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    animate();
    return true;
  }

  resize() {
    if (!this.initialized) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 2 || h < 2) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setDark(isDark) {
    if (!this.initialized) return;
    this.scene.background = new THREE.Color(isDark ? 0x13171d : 0xeae7e0);
  }

  setCeilingVisible(vis, state) {
    this.showCeiling = vis;
    if (state) this.rebuild(state);
  }

  setCameraPreset(preset, state) {
    if (!this.initialized) return;
    const rw = state.room.w, rh = state.room.h;
    if (preset === 'orbit') {
      this.camera.position.set(rw * 0.5 - 4.5, 10.5, rh + 6.5);
      this.controls.target.set(rw * 0.4, 0.8, rh * 0.55);
    } else if (preset === 'eye-dining') {
      this.camera.position.set(rw * 0.5, 1.65, 1.4);
      this.controls.target.set(rw * 0.45, 1.15, rh - 1.0);
    } else if (preset === 'eye-tv') {
      this.camera.position.set(rw * 0.5, 1.65, rh - 1.2);
      this.controls.target.set(rw * 0.5, 1.1, 2.0);
    } else if (preset === 'top') {
      this.camera.position.set(rw * 0.45, 16.5, rh * 0.55 + 0.01);
      this.controls.target.set(rw * 0.45, 0, rh * 0.55);
    }
    this.controls.update();
  }

  captureSnapshot() {
    if (!this.initialized) return null;
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/jpeg', 0.9);
  }

  // Procedural marble floor texture
  _makeMarbleTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#e5e7ea';
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, i * 85 + 20);
      g.bezierCurveTo(170, i * 85 + 60, 340, i * 85 - 20, 512, i * 85 + 30);
      g.stroke();
    }
    g.strokeStyle = 'rgba(130,140,150,0.22)';
    g.lineWidth = 2;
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
    if (!this.initialized) this.init();
    this._clearGroup();

    const rw = state.room.w, rh = state.room.h, ch = state.room.ceilingH || 2.95;

    // Materials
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

    // Optional Ceiling + Recessed LED Track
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

    // 2. Main Hall Perimeter Walls (with low cutaway or full height)
    const addBoxWall = (cx, cz, w, d, h = ch) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matWall);
      m.position.set(cx, h / 2, cz);
      m.castShadow = true; m.receiveShadow = true;
      this.sceneGroup.add(m);
    };
    const wt = 0.14;
    // Bottom wall (TV wall at z = rh)
    addBoxWall(rw / 2, rh + wt / 2, rw + wt * 2, wt, ch);
    // Top wall (dining end at z = 0)
    addBoxWall(rw / 2, -wt / 2, rw + wt * 2, wt, ch);
    // Left wall (upper portion above kitchen, z from 0 to 4.7)
    const kitZone = state.items.find(i => i.id === 'zone-kitchen' && i.visible !== false);
    const leftSolidEnd = kitZone ? Math.max(0.5, kitZone.y - kitZone.h / 2 - 1.3) : rh;
    addBoxWall(-wt / 2, leftSolidEnd / 2, wt, leftSolidEnd, ch);
    // Right wall (window wall with translucent glass openings)
    addBoxWall(rw + wt / 2, rh / 2, wt, rh, 0.35); // low sill strip
    addBoxWall(rw + wt / 2, rh / 2, wt, rh, 0.25);
    const rightHeader = new THREE.Mesh(new THREE.BoxGeometry(wt, 0.35, rh), matWall);
    rightHeader.position.set(rw + wt / 2, ch - 0.175, rh / 2);
    this.sceneGroup.add(rightHeader);

    // 3. Custom Freeform Wall Segments
    for (const wl of (state.walls || [])) {
      const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
      if (len < 0.05) continue;
      const wh = wl.height || ch;
      const geo = new THREE.BoxGeometry(len, wh, wl.thickness || 0.16);
      const mesh = new THREE.Mesh(geo, matWall);
      mesh.position.set((wl.x1 + wl.x2) / 2, wh / 2, (wl.y1 + wl.y2) / 2);
      mesh.rotation.y = -Math.atan2(wl.y2 - wl.y1, wl.x2 - wl.x1);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.sceneGroup.add(mesh);
    }

    // 4. All Items in True 3D
    for (const it of state.items) {
      if (it.visible === false) continue;
      const grp = new THREE.Group();
      grp.position.set(it.x, 0, it.y);
      grp.rotation.y = -(it.angle || 0) * Math.PI / 180;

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

        // Base + seat
        const seat = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.30, bh), matSofa);
        seat.position.y = 0.28; seat.castShadow = true; seat.receiveShadow = true;
        inner.add(seat);
        // Backrest
        const back = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.42, bh * 0.24), matSofa);
        back.position.set(0, 0.56, -bh * 0.38); back.castShadow = true;
        inner.add(back);
        // Armrests
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, bh), matSofa);
        armL.position.set(-bw / 2 + 0.09, 0.48, 0); armL.castShadow = true;
        const armR = armL.clone(); armR.position.x = bw / 2 - 0.09;
        inner.add(armL, armR);
        // Walnut legs
        for (const lx of [-bw / 2 + 0.1, bw / 2 - 0.1]) {
          for (const lz of [-bh / 2 + 0.1, bh / 2 - 0.1]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.15, 8), matWoodDark);
            leg.position.set(lx, 0.075, lz); inner.add(leg);
          }
        }
        // Integrated walnut middle console!
        if (it.type === 'sofa-console') {
          const cons = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.06, bh - 0.04), matWood);
          cons.position.set(0, 0.45, 0); cons.castShadow = true;
          inner.add(cons);
        }
        // Terracotta throw pillows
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
        // Curved walnut armrests & legs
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
        // Two-piece nested round coffee table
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
        // 8 Beige Dining Chairs
        const addChair = (cx, cz, ry) => {
          const cg = new THREE.Group();
          cg.position.set(cx, 0, cz); cg.rotation.y = ry;
          const cs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.40), matCreamCab);
          cs.position.y = 0.45; cs.castShadow = true;
          const cb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.06), matCreamCab);
          cb.position.set(0, 0.66, -0.17); cb.castShadow = true;
          cg.add(cs, cb);
          inner.add(cg);
        };
        for (const cx of [-bw * 0.32, 0, bw * 0.32]) {
          addChair(cx, -bh / 2 - 0.22, 0);
          addChair(cx, bh / 2 + 0.22, Math.PI);
        }
        addChair(-bw / 2 - 0.22, 0, Math.PI / 2);
        addChair(bw / 2 + 0.22, 0, -Math.PI / 2);
        grp.add(inner);
      } else if (it.type === 'island') {
        // Open-overhang kitchen island! Recessed cream base + cantilevered walnut top
        const base = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.65, 0.88, it.h - 0.02), matCreamCab);
        base.position.set(-it.w * 0.17, 0.44, 0); base.castShadow = true; base.receiveShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.055, it.h), matWood);
        top.position.set(0, 0.905, 0); top.castShadow = true;
        grp.add(base, top);
      } else if (it.type === 'stool') {
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.07, 20), matTerra);
        seat.position.y = 0.66; seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.05), matTerra);
        back.position.set(0.14, 0.78, 0); back.rotation.y = Math.PI / 2;
        for (const a of [0.7, 2.3, 3.9, 5.5]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.64, 8), matWoodDark);
          leg.position.set(Math.cos(a) * 0.14, 0.32, Math.sin(a) * 0.14);
          grp.add(leg);
        }
        grp.add(seat, back);
      } else if (it.type === 'tv') {
        // Floating walnut TV console + wall-mounted black TV
        const cons = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.32, it.h), matCreamCab);
        cons.position.y = 0.42; cons.castShadow = true;
        const consTop = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.04, it.h), matWood);
        consTop.position.y = 0.59;
        const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(Math.min(it.w * 0.72, 1.55), 0.92, 0.045), new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.15, metalness: 0.3 }));
        tvScreen.position.set(0, 1.38, it.h * 0.35); tvScreen.castShadow = true;
        grp.add(cons, consTop, tvScreen);
      } else if (it.type === 'cabinet') {
        // Lower cream cabinet + warm wood countertop + upper wood & cream cabinets
        const low = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.88, it.h), matCreamCab);
        low.position.y = 0.44; low.castShadow = true;
        const cnt = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.04, it.h), matWood);
        cnt.position.y = 0.90;
        const mid = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.72, it.h * 0.58), matWood);
        mid.position.y = 1.88; mid.castShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.65, it.h * 0.85), matCreamCab);
        top.position.y = 2.58;
        grp.add(low, cnt, mid, top);
      } else if (it.type === 'window' || it.type === 'window-terrace') {
        const wh = it.type === 'window-terrace' ? ch - 0.35 : 1.7;
        const wy = it.type === 'window-terrace' ? wh / 2 : 0.75 + wh / 2;
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.04, wh, it.h), matGlass);
        glass.position.y = wy;
        const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, it.h), matFrame); fTop.position.y = wy + wh / 2;
        const fBot = fTop.clone(); fBot.position.y = wy - wh / 2;
        grp.add(glass, fTop, fBot);
        const panels = Math.max(2, Math.round(it.h / 1.4));
        for (let i = 0; i <= panels; i++) {
          const mul = new THREE.Mesh(new THREE.BoxGeometry(0.10, wh, 0.05), matFrame);
          mul.position.set(0, wy, -it.h / 2 + (it.h / panels) * i);
          grp.add(mul);
        }
      } else if (it.type === 'glass-door') {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.25, it.h), matSmoked);
        door.position.y = 1.125;
        grp.add(door);
      } else if (it.type === 'plant') {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.38, 16), matCreamCab);
        pot.position.y = 0.19; pot.castShadow = true;
        const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), new THREE.MeshStandardMaterial({ color: 0x457554, roughness: 0.85 }));
        foliage.position.y = 0.65; foliage.scale.set(1, 1.35, 1); foliage.castShadow = true;
        grp.add(pot, foliage);
      } else if (it.type === 'column') {
        const col = new THREE.Mesh(new THREE.BoxGeometry(it.w, ch, it.h), matWall);
        col.position.y = ch / 2; col.castShadow = true;
        grp.add(col);
      } else if (it.type === 'bed') {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.45, it.h), matSofa);
        frame.position.y = 0.225; frame.castShadow = true;
        const head = new THREE.Mesh(new THREE.BoxGeometry(it.w, 1.0, 0.12), matWood);
        head.position.set(0, 0.5, -it.h / 2 + 0.06);
        grp.add(frame, head);
      } else if (it.type !== 'label' && it.type !== 'door') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.75, it.h), new THREE.MeshStandardMaterial({ color: it.color || '#c8b8a2', roughness: 0.7 }));
        box.position.y = 0.375; box.castShadow = true;
        grp.add(box);
      }

      this.sceneGroup.add(grp);
    }
  }
}
