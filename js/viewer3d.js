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
    this.wallCutMode = 'full'; // 'full' | 'half' (Homestyler architectural cutaway!)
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
    this._targetYaw = 0;
    this._targetPitch = -0.05;
    this.walkKeys = { fwd: false, back: false, left: false, right: false, turnL: false, turnR: false };
    this._walkVel = { x: 0, z: 0 };
    this.lightMood = 'day'; // 'day' | 'sunset' | 'night'
    this.displayStyle = 'material'; // 'material' | 'white' | 'wireframe'
    this._lights = null;
    this._lookDrag = null;
    this._tapStart = null;
    this._lastState = null;
  }

  async init() {
    if (this.initialized) return true;
    const loaded = await loadThree();
    if (!loaded) return false;
    this.initialized = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe6ecf2);
    this.scene.fog = new THREE.Fog(0xe6ecf2, 26, 68);

    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.08, 120);
    this.camera.position.set(2.5, 10.5, 15.5);

    const isMobile = window.innerWidth <= 880;
    this._isMobile = isMobile;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: isMobile ? 'low-power' : 'default', preserveDrawingBuffer: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.container.appendChild(this.renderer.domElement);

    // Procedural PMREM Studio Reflections (calibrated mid-tone contrast so whites NEVER blow out!)
    this._setupEnvironmentReflections();
    // Crisp Daylight Sky & Horizon Dome outside windows (like Planner 5D 360° Walkthrough!)
    this._setupSkyDome();
    this._contactShadowTex = this._makeContactShadowTexture();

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

    // Balanced Architectural Daylight (rich corner depth & warm contrast — never washed out!)
    const hemi = new THREE.HemisphereLight(0xfff6e8, 0x8f867b, 0.52);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffecc8, 1.05);
    sun.position.set(13, 12, 3);
    sun.castShadow = true;
    const smSize = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(smSize, smSize);
    sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);

    const bounce = new THREE.DirectionalLight(0xd8e6f8, 0.24);
    bounce.position.set(-9, 8, 11);
    this.scene.add(bounce);

    const warmInterior = new THREE.PointLight(0xffdfb0, 0.35, 16);
    warmInterior.position.set(2.5, 2.7, 8.2);
    this.scene.add(warmInterior);
    this._lights = { hemi, sun, bounce, warmInterior };

    this.sceneGroup = new THREE.Group();
    this.scene.add(this.sceneGroup);

    this.raycaster = new THREE.Raycaster();
    this._bindInteractions();

    // TRUE ON-DEMAND RENDER LOOP (0.0% GPU/Battery when idle!)
    this._renderUntil = performance.now() + 800;
    let lastT = performance.now();
    const animate = now => {
      const yawDiff = Math.abs(this._targetYaw - this.walkYaw) + Math.abs(this._targetPitch - this.walkPitch);
      const anyKey = this.walkKeys.fwd || this.walkKeys.back || this.walkKeys.left || this.walkKeys.right || this.walkKeys.turnL || this.walkKeys.turnR || this._lookDrag || Math.hypot(this._walkVel.x, this._walkVel.z) > 0.02 || (this.walkMode && yawDiff > 0.001);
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
      this.cb.onCameraMove?.(this.getCameraPose());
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
    dom.style.cursor = 'grab';
    dom.addEventListener('contextmenu', e => { if (this.walkMode) e.preventDefault(); });
    dom.addEventListener('pointerdown', e => {
      this._tapStart = { x: e.clientX, y: e.clientY, t: Date.now() };
      dom.style.cursor = 'grabbing';
      if (this.walkMode) {
        dom.setPointerCapture(e.pointerId);
        this._lookDrag = {
          id: e.pointerId,
          btn: e.button,
          x: e.clientX,
          y: e.clientY,
          yaw: this._targetYaw,
          pitch: this._targetPitch,
          camX: this.camera.position.x,
          camZ: this.camera.position.z
        };
      }
    });
    dom.addEventListener('pointermove', e => {
      if (this.walkMode && this._lookDrag && this._lookDrag.id === e.pointerId) {
        const dx = e.clientX - this._lookDrag.x;
        const dy = e.clientY - this._lookDrag.y;
        if (this._lookDrag.btn === 2 || e.shiftKey) {
          // Right-click or Shift+drag smoothly strafes horizontally!
          const rightX = -Math.cos(this.walkYaw), rightZ = Math.sin(this.walkYaw);
          const fwdX = Math.sin(this.walkYaw), fwdZ = Math.cos(this.walkYaw);
          this.camera.position.x = this._lookDrag.camX - rightX * dx * 0.012 + fwdX * dy * 0.012;
          this.camera.position.z = this._lookDrag.camZ - rightZ * dx * 0.012 + fwdZ * dy * 0.012;
        } else {
          // Natural Street-View / Coohom grab-and-drag rotation (consistent with OrbitControls!)
          this._targetYaw = this._lookDrag.yaw + dx * 0.0038;
          this._targetPitch = Math.max(-0.82, Math.min(0.82, this._lookDrag.pitch + dy * 0.0032));
        }
        this.requestRender(650);
      }
    });
    const endDrag = e => {
      dom.style.cursor = 'grab';
      if (this._lookDrag && this._lookDrag.id === e.pointerId) this._lookDrag = null;
      if (this._tapStart && e.type === 'pointerup') {
        if (Math.hypot(e.clientX - this._tapStart.x, e.clientY - this._tapStart.y) < 10 && Date.now() - this._tapStart.t < 350) {
          this._raycastSelect(e.clientX, e.clientY);
        }
      }
      this._tapStart = null;
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);
    dom.addEventListener('lostpointercapture', endDrag);
    // Mouse wheel in Walk Mode walks smoothly forward/backward (like Coohom & Matterport!)
    dom.addEventListener('wheel', e => {
      if (!this.walkMode) return;
      e.preventDefault();
      const step = (e.deltaY < 0 ? 1 : -1) * 0.55;
      this.camera.position.x += Math.sin(this.walkYaw) * step;
      this.camera.position.z += Math.cos(this.walkYaw) * step;
      this._applyWalkCameraLook();
      this.requestRender(500);
    }, { passive: false });
    // Layout-independent physical key codes (e.code): works identically on Persian (ص ث ق ف) AND English (W A S D) keyboards!
    window.addEventListener('keydown', e => {
      if (!this.isActive || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const c = e.code;
      if (c === 'KeyW' || c === 'ArrowUp')    { if (c.startsWith('Arrow')) e.preventDefault(); this.walkKeys.fwd = true; this.requestRender(1400); }
      if (c === 'KeyS' || c === 'ArrowDown')  { if (c.startsWith('Arrow')) e.preventDefault(); this.walkKeys.back = true; this.requestRender(1400); }
      if (c === 'KeyA' || c === 'ArrowLeft')  { if (c.startsWith('Arrow')) e.preventDefault(); this.walkKeys.left = true; this.requestRender(1400); }
      if (c === 'KeyD' || c === 'ArrowRight') { if (c.startsWith('Arrow')) e.preventDefault(); this.walkKeys.right = true; this.requestRender(1400); }
      if (c === 'KeyQ') { this.walkKeys.turnL = true; this.requestRender(1400); }
      if (c === 'KeyE') { this.walkKeys.turnR = true; this.requestRender(1400); }
    });
    window.addEventListener('keyup', e => {
      const c = e.code;
      if (c === 'KeyW' || c === 'ArrowUp') this.walkKeys.fwd = false;
      if (c === 'KeyS' || c === 'ArrowDown') this.walkKeys.back = false;
      if (c === 'KeyA' || c === 'ArrowLeft') this.walkKeys.left = false;
      if (c === 'KeyD' || c === 'ArrowRight') this.walkKeys.right = false;
      if (c === 'KeyQ') this.walkKeys.turnL = false;
      if (c === 'KeyE') this.walkKeys.turnR = false;
    });
    window.addEventListener('blur', () => {
      this.walkKeys = { fwd: false, back: false, left: false, right: false, turnL: false, turnR: false };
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

  setWalkMode(enabled, state, customPose = null) {
    const prevWalk = this.walkMode;
    this.walkMode = enabled;
    this._walkVel = { x: 0, z: 0 };
    if (!this.initialized) return;
    this.controls.enabled = !enabled;
    if (prevWalk !== enabled && state) this.rebuild(state);
    if (enabled) {
      if (customPose) {
        this.camera.position.set(customPose.x, 1.58, customPose.y);
        // Convert 2D atan2(dz, dx) angle to Three.js walkYaw = atan2(dx, dz)
        this.walkYaw = Math.PI / 2 - customPose.angle;
        this.walkPitch = -0.04;
      } else {
        // Keep current viewing direction & position if already inside, otherwise step cleanly to center!
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        const curX = this.camera.position.x, curZ = this.camera.position.z;
        const rw = state?.room?.w || 5, rh = state?.room?.h || 11;
        const inside = curX >= -14 && curX <= rw + 5 && curZ >= -3 && curZ <= rh + 4 && this.camera.position.y < 3.6;
        if (!inside) {
          this.camera.position.set(rw * 0.5, 1.58, Math.min(2.4, rh * 0.25));
          this.walkYaw = 0;
        } else {
          this.camera.position.y = 1.58;
          this.walkYaw = Math.atan2(dir.x, dir.z);
        }
        this.walkPitch = -0.04;
      }
      this._targetYaw = this.walkYaw;
      this._targetPitch = this.walkPitch;
      this._applyWalkCameraLook();
      this.requestRender(600);
    }
  }

  setWalkInput(dir, active) {
    if (dir in this.walkKeys) {
      this.walkKeys[dir] = active;
      if (active) this.requestRender(1400);
    }
  }

  _applyWalkCameraLook() {
    const dir = new THREE.Vector3(Math.sin(this.walkYaw) * Math.cos(this.walkPitch), Math.sin(this.walkPitch), Math.cos(this.walkYaw) * Math.cos(this.walkPitch));
    this.camera.lookAt(this.camera.position.clone().add(dir));
  }

  _stepWalk(dt) {
    // Smooth FPS character turning (Q/E + silky mouse-drag easing) & eased movement inertia!
    if (this.walkKeys.turnL) this._targetYaw += 1.9 * dt;
    if (this.walkKeys.turnR) this._targetYaw -= 1.9 * dt;

    const rotEase = Math.min(1, dt * 16);
    this.walkYaw += (this._targetYaw - this.walkYaw) * rotEase;
    this.walkPitch += (this._targetPitch - this.walkPitch) * rotEase;

    const maxSpeed = 3.2;
    const fwdX = Math.sin(this.walkYaw), fwdZ = Math.cos(this.walkYaw);
    const rightX = -Math.cos(this.walkYaw), rightZ = Math.sin(this.walkYaw);

    let inF = (this.walkKeys.fwd ? 1 : 0) - (this.walkKeys.back ? 1 : 0);
    let inR = (this.walkKeys.right ? 1 : 0) - (this.walkKeys.left ? 1 : 0);
    const mag = Math.hypot(inF, inR);
    if (mag > 1) { inF /= mag; inR /= mag; }

    const targetVx = (fwdX * inF + rightX * inR) * maxSpeed;
    const targetVz = (fwdZ * inF + rightZ * inR) * maxSpeed;
    const ease = Math.min(1, dt * 11);
    this._walkVel.x += (targetVx - this._walkVel.x) * ease;
    this._walkVel.z += (targetVz - this._walkVel.z) * ease;

    this.camera.position.x += this._walkVel.x * dt;
    this.camera.position.z += this._walkVel.z * dt;
    this.camera.position.y = 1.58;
    this._applyWalkCameraLook();
  }

  // Render a crisp live 3D interior preview from the 2D Camera Pin onto a small preview <canvas>!
  async renderPoseToCanvas(pose, targetCanvas, state, forceRebuild = false) {
    if (!targetCanvas || !pose) return;
    if (!this.initialized) {
      const ok = await this.init();
      if (!ok) return;
      forceRebuild = true;
    }
    const prevCeil = this.showCeiling;
    if (forceRebuild || !this._lastState || this._lastState !== state) {
      this._lastState = state;
      this.showCeiling = true;
      this.rebuild(state);
      this.showCeiling = prevCeil;
    }
    const prevW = this.renderer.domElement.width / this.renderer.getPixelRatio();
    const prevH = this.renderer.domElement.height / this.renderer.getPixelRatio();
    const prevPos = this.camera.position.clone();
    const prevQuat = this.camera.quaternion.clone();
    const prevAspect = this.camera.aspect;
    const hadRing = !!this.selRing;
    if (this.selRing) this.selRing.visible = false;

    const pw = targetCanvas.width || 240, ph = targetCanvas.height || 160;
    this.renderer.setSize(pw, ph, false);
    this.camera.aspect = pw / ph;
    this.camera.updateProjectionMatrix();

    const yaw = Math.PI / 2 - (pose.angle || 0);
    this.camera.position.set(pose.x, 1.55, pose.y);
    this.camera.lookAt(pose.x + Math.sin(yaw) * 3, 1.45, pose.y + Math.cos(yaw) * 3);
    this.renderer.render(this.scene, this.camera);

    const ctx = targetCanvas.getContext('2d');
    ctx.clearRect(0, 0, pw, ph);
    ctx.drawImage(this.renderer.domElement, 0, 0, pw, ph);

    // Restore main renderer size & camera cleanly
    if (prevW > 2 && prevH > 2) this.renderer.setSize(prevW, prevH, false);
    this.camera.aspect = prevAspect;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(prevPos);
    this.camera.quaternion.copy(prevQuat);
    if (hadRing && this.selRing) this.selRing.visible = true;
  }

  setLightingMood(mood) {
    this.lightMood = mood || 'day';
    if (!this.initialized || !this._lights) return;
    const { hemi, sun, bounce, warmInterior } = this._lights;
    if (mood === 'sunset') {
      hemi.color.setHex(0xffd7b0); hemi.groundColor.setHex(0x6e5b4e); hemi.intensity = 0.45;
      sun.color.setHex(0xff9e57); sun.intensity = 1.25; sun.position.set(16, 4.5, 5);
      bounce.color.setHex(0xc9b3d9); bounce.intensity = 0.22;
      warmInterior.color.setHex(0xffcc88); warmInterior.intensity = 0.65;
      this.renderer.toneMappingExposure = 0.90;
    } else if (mood === 'night') {
      hemi.color.setHex(0x6e85ad); hemi.groundColor.setHex(0x282d38); hemi.intensity = 0.26;
      sun.color.setHex(0x88a8dc); sun.intensity = 0.22; sun.position.set(10, 12, 3);
      bounce.color.setHex(0x4b638a); bounce.intensity = 0.14;
      warmInterior.color.setHex(0xffcf87); warmInterior.intensity = 1.45;
      this.renderer.toneMappingExposure = 0.96;
    } else {
      hemi.color.setHex(0xfff6e8); hemi.groundColor.setHex(0x8f867b); hemi.intensity = 0.52;
      sun.color.setHex(0xffecc8); sun.intensity = 1.05; sun.position.set(13, 12, 3);
      bounce.color.setHex(0xd8e6f8); bounce.intensity = 0.24;
      warmInterior.color.setHex(0xffdfb0); warmInterior.intensity = 0.35;
      this.renderer.toneMappingExposure = 0.88;
    }
    this.requestRender(600);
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

  setDisplayStyle(style) {
    this.displayStyle = style || 'material';
    if (!this.initialized || !this.scene) return;
    if (this.displayStyle === 'white') {
      if (!this._whiteClayMat) {
        this._whiteClayMat = new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.85, metalness: 0.02 });
      }
      this.scene.overrideMaterial = this._whiteClayMat;
    } else if (this.displayStyle === 'wireframe') {
      if (!this._wireMat) {
        this._wireMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, wireframe: true });
      }
      this.scene.overrideMaterial = this._wireMat;
    } else {
      this.scene.overrideMaterial = null;
    }
    this.requestRender(500);
  }

  getFullCameraState() {
    if (!this.initialized || !this.camera) return null;
    return {
      walkMode: this.walkMode,
      pos: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      target: this.controls ? [this.controls.target.x, this.controls.target.y, this.controls.target.z] : [0, 1, 0],
      yaw: this.walkYaw,
      pitch: this.walkPitch
    };
  }

  applyCameraState(cam, state) {
    if (!this.initialized || !cam) return;
    if (cam.walkMode) {
      this.walkMode = true;
      this.controls.enabled = false;
      this.camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
      this.walkYaw = this._targetYaw = cam.yaw || 0;
      this.walkPitch = this._targetPitch = cam.pitch || -0.05;
      if (state) this.rebuild(state);
      this._applyWalkCameraLook();
    } else {
      this.walkMode = false;
      this.controls.enabled = true;
      this.camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
      this.controls.target.set(cam.target[0], cam.target[1], cam.target[2]);
      this.controls.update();
    }
    this.requestRender(600);
    this.cb.onCameraMove?.(this.getCameraPose());
  }

  setWallCutMode(mode, state) {
    this.wallCutMode = mode === 'half' ? 'half' : 'full';
    if (state) this.rebuild(state);
  }

  getCameraPose() {
    if (!this.initialized || !this.camera) return null;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return {
      x: this.camera.position.x,
      y: this.camera.position.z,
      angle: Math.atan2(dir.z, dir.x)
    };
  }

  teleportTo(x, y) {
    if (!this.initialized || !this.camera) return;
    if (this.walkMode) {
      this.camera.position.set(x, 1.60, y);
      this._applyWalkCameraLook();
    } else {
      const dx = x - this.controls.target.x;
      const dz = y - this.controls.target.z;
      this.controls.target.set(x, 0.9, y);
      this.camera.position.x += dx;
      this.camera.position.z += dz;
      this.controls.update();
    }
    this.requestRender(500);
    this.cb.onCameraMove?.(this.getCameraPose());
  }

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

  _setupEnvironmentReflections() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x6e7b88);
      // Calibrated high-contrast studio panels so glossy surfaces reflect crisp highlights without washing out matte walls!
      const matSkyLight = new THREE.MeshBasicMaterial({ color: 0xeaf3fc });
      const matWarmLight = new THREE.MeshBasicMaterial({ color: 0xdec49e });
      const matFloorBounce = new THREE.MeshBasicMaterial({ color: 0x6b6257 });
      const pTop = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), matWarmLight);
      pTop.position.set(0, 6, 0); pTop.rotation.x = Math.PI / 2;
      const pWin1 = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), matSkyLight);
      pWin1.position.set(8, 2, 0); pWin1.rotation.y = -Math.PI / 2;
      const pWin2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), matSkyLight);
      pWin2.position.set(-8, 3, 2); pWin2.rotation.y = Math.PI / 2;
      const pBot = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), matFloorBounce);
      pBot.position.set(0, -4, 0); pBot.rotation.x = -Math.PI / 2;
      envScene.add(pTop, pWin1, pWin2, pBot);
      const envRT = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = envRT.texture;
      pmrem.dispose();
    } catch (e) { console.warn('PMREM env init skipped:', e); }
  }

  _setupSkyDome() {
    const c = document.createElement('canvas'); c.width = 32; c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.00, '#6ba6d8');
    grad.addColorStop(0.32, '#a7cde8');
    grad.addColorStop(0.49, '#e7eff5');
    grad.addColorStop(0.51, '#cfd7dc');
    grad.addColorStop(0.56, '#b7c0c4');
    grad.addColorStop(1.00, '#a2a7aa');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(56, 24, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.position.set(0, 2, 0);
    this._skyDome = sky;
    this.scene.add(sky);
  }

  _makeContactShadowTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(15, 20, 28, 0.34)');
    grad.addColorStop(0.55, 'rgba(15, 20, 28, 0.16)');
    grad.addColorStop(1.0, 'rgba(15, 20, 28, 0.0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  _addContactShadow(grp, w, h) {
    if (!this._contactShadowTex) return;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.18, h * 1.18),
      new THREE.MeshBasicMaterial({ map: this._contactShadowTex, transparent: true, depthWrite: false })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.004;
    grp.add(plane);
  }

  _makeWallAOTexture(baseHex = '#e6e1d8') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = baseHex; g.fillRect(0, 0, 256, 256);
    // Soft Coohom-style ceiling-to-wall & floor-to-wall Ambient Occlusion shadow gradients!
    const vGrad = g.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0.00, 'rgba(35, 30, 25, 0.22)');
    vGrad.addColorStop(0.14, 'rgba(35, 30, 25, 0.04)');
    vGrad.addColorStop(0.50, 'rgba(255, 255, 255, 0.02)');
    vGrad.addColorStop(0.88, 'rgba(35, 30, 25, 0.03)');
    vGrad.addColorStop(1.00, 'rgba(35, 30, 25, 0.20)');
    g.fillStyle = vGrad; g.fillRect(0, 0, 256, 256);
    // Subtle vertical corner edge shading
    const hGrad = g.createLinearGradient(0, 0, 256, 0);
    hGrad.addColorStop(0.00, 'rgba(30, 28, 25, 0.13)');
    hGrad.addColorStop(0.08, 'rgba(30, 28, 25, 0.0)');
    hGrad.addColorStop(0.92, 'rgba(30, 28, 25, 0.0)');
    hGrad.addColorStop(1.00, 'rgba(30, 28, 25, 0.13)');
    g.fillStyle = hGrad; g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _makeWindowReflectionTexture(panels = 3) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    // Soft bright mirrored window sky reflection fading away from wall (exact Coohom floor sheen!)
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0.0, 'rgba(232, 244, 255, 0.0)');
    grad.addColorStop(0.18, 'rgba(238, 247, 255, 0.34)');
    grad.addColorStop(0.62, 'rgba(242, 249, 255, 0.26)');
    grad.addColorStop(1.0, 'rgba(245, 250, 255, 0.0)');
    g.fillStyle = grad; g.fillRect(16, 12, 224, 232);
    // Subtle dark reflected window frame & mullions
    g.strokeStyle = 'rgba(40, 48, 58, 0.20)';
    g.lineWidth = 5;
    g.strokeRect(26, 14, 190, 228);
    for (let i = 1; i < panels; i++) {
      const y = 14 + (228 / panels) * i;
      g.beginPath(); g.moveTo(26, y); g.lineTo(216, y); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _makeFabricTexture(baseHex, grainHex) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = baseHex; g.fillRect(0, 0, 256, 256);
    // Subtle bouclé / woven linen crosshatch
    g.fillStyle = grainHex;
    for (let y = 0; y < 256; y += 4) {
      g.globalAlpha = 0.09 + ((y * 7) % 10) * 0.008;
      g.fillRect(0, y, 256, 1.5);
    }
    for (let x = 0; x < 256; x += 4) {
      g.globalAlpha = 0.07 + ((x * 11) % 10) * 0.007;
      g.fillRect(x, 0, 1.5, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 3);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _roundedBoxGeo(w, h, d, r = 0.04) {
    // On mobile GPUs, use ultra-fast low-poly BoxGeometry for 60fps smooth walkthrough & instant rebuilds!
    if (this._isMobile) return new THREE.BoxGeometry(w, h, d);
    const rad = Math.min(r, w * 0.45, d * 0.45, h * 0.45);
    const hw = w / 2 - rad, hd = d / 2 - rad;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hd - rad);
    shape.lineTo(hw, -hd - rad);
    shape.quadraticCurveTo(hw + rad, -hd - rad, hw + rad, -hd);
    shape.lineTo(hw + rad, hd);
    shape.quadraticCurveTo(hw + rad, hd + rad, hw, hd + rad);
    shape.lineTo(-hw, hd + rad);
    shape.quadraticCurveTo(-hw - rad, hd + rad, -hw - rad, hd);
    shape.lineTo(-hw - rad, -hd);
    shape.quadraticCurveTo(-hw - rad, -hd - rad, -hw, -hd - rad);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, h - rad * 1.2),
      bevelEnabled: true,
      bevelThickness: rad * 0.6,
      bevelSize: rad * 0.45,
      bevelSegments: 2,
      curveSegments: 4
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();
    return geo;
  }

  rebuild(state) {
    if (!this.initialized) return;
    this._clearGroup();

    const rw = state.room.w, rh = state.room.h, ch = state.room.ceilingH || 2.95;
    const theme = state.theme || {};
    const wallHex = theme.wallColor || '#e6e1d8';
    const floorStyle = theme.floorStyle || 'marble';
    const cached = (key, fn) => {
      if (!this._texCache.has(key)) this._texCache.set(key, fn());
      return this._texCache.get(key);
    };
    const woodTex = cached('wood', () => this._makeWoodTexture('#b0794d', '#7f4f28'));
    const woodDarkTex = cached('woodDark', () => this._makeWoodTexture('#784c2b', '#4d2c15'));
    const sofaTex = cached('sofa', () => this._makeFabricTexture('#f6f2ea', '#c7bfb0'));
    const terraTex = cached('terra', () => this._makeFabricTexture('#d2623a', '#8c3518'));
    const marbleTex = cached('marble', () => this._makeMarbleTexture());

    const wallAoTex = cached(`wallAo:${wallHex}`, () => this._makeWallAOTexture(wallHex));
    const matWall = new THREE.MeshStandardMaterial({ map: wallAoTex, roughness: 0.90, envMapIntensity: 0.20 });
    const matCeil = new THREE.MeshStandardMaterial({ map: cached('ceilAo', () => this._makeWallAOTexture('#ede9e1')), roughness: 0.92, envMapIntensity: 0.16 });
    const matBaseboard = new THREE.MeshStandardMaterial({ color: 0xc2bab0, roughness: 0.58, envMapIntensity: 0.30 });
    const matWood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.44, metalness: 0.05, envMapIntensity: 0.55 });
    const matWoodDark = new THREE.MeshStandardMaterial({ map: woodDarkTex, roughness: 0.42, metalness: 0.06, envMapIntensity: 0.55 });
    const matCreamCab = new THREE.MeshStandardMaterial({ color: 0xd4cab9, roughness: 0.52, metalness: 0.04, envMapIntensity: 0.38 });
    const matSofa = new THREE.MeshStandardMaterial({ map: sofaTex, roughness: 0.92, envMapIntensity: 0.25 });
    const matTerra = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.84, envMapIntensity: 0.28 });
    const matCeramic = new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.24, metalness: 0.06, envMapIntensity: 0.65 });
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xc9a049, roughness: 0.24, metalness: 0.82, envMapIntensity: 0.95 });
    const matGlass = new THREE.MeshPhysicalMaterial({ color: 0xe3f3ff, emissive: 0xdbf0ff, emissiveIntensity: 0.42, transparent: true, opacity: 0.42, roughness: 0.05, metalness: 0.08, envMapIntensity: 0.95 });
    const matCurtain = new THREE.MeshStandardMaterial({ color: 0xf2ede4, transparent: true, opacity: 0.72, roughness: 0.95, envMapIntensity: 0.20, side: THREE.DoubleSide });
    const matSmoked = new THREE.MeshPhysicalMaterial({ color: 0x101720, transparent: true, opacity: 0.76, roughness: 0.08, metalness: 0.24, envMapIntensity: 0.95 });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.36, metalness: 0.48, envMapIntensity: 0.65 });
    const matMarble = new THREE.MeshPhysicalMaterial({ map: marbleTex, color: 0xddd7cc, roughness: 0.16, metalness: 0.04, clearcoat: 0.50, clearcoatRoughness: 0.20, envMapIntensity: 0.68 });
    const matSteel = new THREE.MeshStandardMaterial({ color: 0x8a939f, roughness: 0.24, metalness: 0.78, envMapIntensity: 0.90 });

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
      // Homestyler-style crisp architectural 3D ground grid around the apartment!
      const gridSize = Math.max(40, Math.ceil(Math.max(rw, rh) * 3.2));
      const gridHelper = new THREE.GridHelper(gridSize, gridSize, 0xc3cbd4, 0xd8dee6);
      gridHelper.position.set(rw / 2 - 2, -0.095, rh / 2);
      gridHelper.material.transparent = true;
      gridHelper.material.opacity = 0.55;
      this.sceneGroup.add(gridHelper);

      let mainFloorMat = matMarble;
      if (floorStyle === 'oak') {
        const oakF = this._makeWoodTexture('#cfa87c', '#a37b4f');
        oakF.repeat.set(Math.max(2, rw * 0.5), Math.max(2, rh * 0.5));
        mainFloorMat = new THREE.MeshStandardMaterial({ map: oakF, roughness: 0.42, envMapIntensity: 0.45 });
      } else if (floorStyle === 'walnut') {
        const walF = this._makeWoodTexture('#8a5e3c', '#5e3c22');
        walF.repeat.set(Math.max(2, rw * 0.5), Math.max(2, rh * 0.5));
        mainFloorMat = new THREE.MeshStandardMaterial({ map: walF, roughness: 0.40, envMapIntensity: 0.48 });
      } else if (floorStyle === 'concrete') {
        mainFloorMat = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.72, envMapIntensity: 0.30 });
      } else if (floorStyle === 'tile-gray') {
        mainFloorMat = new THREE.MeshPhysicalMaterial({ map: this._makeMarbleTexture(), color: 0xbac0c8, roughness: 0.22, clearcoat: 0.4, envMapIntensity: 0.55 });
      }
      const floor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.1, rh), mainFloorMat);
      floor.position.set(rw / 2, -0.05, rh / 2); floor.receiveShadow = true;
      this.sceneGroup.add(floor);
    }

    if ((this.showCeiling || this.walkMode) && !isGarden) {
      // Full apartment ceiling covering living room + kitchen + hallway + bedrooms (with soft corner AO!)
      let cMinX = 0, cMaxX = rw, cMinZ = 0, cMaxZ = rh;
      for (const wl of (state.walls || [])) {
        cMinX = Math.min(cMinX, wl.x1, wl.x2); cMaxX = Math.max(cMaxX, wl.x1, wl.x2);
        cMinZ = Math.min(cMinZ, wl.y1, wl.y2); cMaxZ = Math.max(cMaxZ, wl.y1, wl.y2);
      }
      const ceil = new THREE.Mesh(new THREE.BoxGeometry((cMaxX - cMinX) + 0.3, 0.08, (cMaxZ - cMinZ) + 0.3), matCeil);
      ceil.position.set((cMinX + cMaxX) / 2, ch + 0.04, (cMinZ + cMaxZ) / 2);
      this.sceneGroup.add(ceil);
      const matLed = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
      const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, rh - 1.2), matLed);
      ledL.position.set(0.55, ch - 0.01, rh / 2);
      const ledR = ledL.clone(); ledR.position.x = rw - 0.55;
      const ledF = new THREE.Mesh(new THREE.BoxGeometry(rw - 1.1, 0.02, 0.045), matLed);
      ledF.position.set(rw / 2, ch - 0.01, rh - 0.6);
      this.sceneGroup.add(ledL, ledR, ledF);
      // Recessed warm architectural ceiling downlights (Planner 5D walkthrough vibe!)
      const spotRingGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.015, 18);
      const spotLensGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.018, 16);
      const matSpotLens = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
      for (const sx of [rw * 0.28, rw * 0.72]) {
        for (const sz of [rh * 0.20, rh * 0.50, rh * 0.78]) {
          const ring = new THREE.Mesh(spotRingGeo, matFrame); ring.position.set(sx, ch - 0.008, sz);
          const lens = new THREE.Mesh(spotLensGeo, matSpotLens); lens.position.set(sx, ch - 0.011, sz);
          this.sceneGroup.add(ring, lens);
        }
      }
    }

    // 2. ALL Walls + Crisp Baseboards (قرنیز) + Homestyler Half-Wall Cutaway Support!
    const lv = state.layerVis || {};
    const cutH = this.wallCutMode === 'half' && !isGarden ? 1.15 : null;
    if (lv.walls !== false) for (const wl of (state.walls || [])) {
      const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
      if (len < 0.05) continue;
      const wh = cutH ? Math.min(wl.height || ch, cutH) : (wl.height || ch);
      const thick = wl.thickness || 0.16;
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
      if (it.type === 'rug' && lv.rugs === false) continue;
      if (it.type !== 'rug' && !it.type.startsWith('zone-') && !['door', 'glass-door', 'glass-wall', 'window', 'window-terrace', 'column'].includes(it.type) && lv.furniture === false) continue;
      const grp = new THREE.Group();
      grp.position.set(it.x, it.elevation || 0, it.y);
      grp.rotation.y = -(it.angle || 0) * Math.PI / 180;
      grp.userData = { itemId: it.id, w: it.w, h: it.h };

      if (it.type.startsWith('zone-')) {
        const nm = String(it.name || '');
        let zMat;
        if (/اتاق|مستر|خواب|Bedroom/i.test(nm) && !/حمام/i.test(nm)) {
          zMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xdec8ae, roughness: 0.48, envMapIntensity: 0.42 });
        } else if (/حمام|دستشویی|Bath|WC/i.test(nm)) {
          zMat = new THREE.MeshStandardMaterial({ color: 0xbfc8d1, roughness: 0.35, envMapIntensity: 0.40 });
        } else if (it.type === 'zone-terrace') {
          zMat = new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.78, envMapIntensity: 0.25 });
        } else {
          zMat = matMarble;
        }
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

        // Tapered oak legs + slim recessed frame plinth
        const plinth = new THREE.Mesh(this._roundedBoxGeo(bw - 0.04, 0.05, bh - 0.04, 0.02), matWoodDark);
        plinth.position.y = 0.145; inner.add(plinth);
        for (const lx of [-bw / 2 + 0.10, bw / 2 - 0.10]) for (const lz of [-bh / 2 + 0.10, bh / 2 - 0.10]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.013, 0.14, 12), matWoodDark);
          leg.position.set(lx, 0.07, lz); leg.castShadow = true; inner.add(leg);
        }

        // Sculpted lower deck
        const deck = new THREE.Mesh(this._roundedBoxGeo(bw, 0.11, bh, 0.03), matSofa);
        deck.position.y = 0.22; deck.castShadow = true; deck.receiveShadow = true;
        inner.add(deck);

        // Rounded sculpted armrests
        const armW = Math.min(0.18, bw * 0.10);
        const armGeo = this._roundedBoxGeo(armW, 0.36, bh - 0.02, 0.045);
        const armL = new THREE.Mesh(armGeo, matSofa);
        armL.position.set(-bw / 2 + armW / 2, 0.44, 0); armL.castShadow = true;
        const armR = armL.clone(); armR.position.x = bw / 2 - armW / 2;
        // Backrest shell
        const backShell = new THREE.Mesh(this._roundedBoxGeo(bw - 0.02, 0.46, 0.16, 0.04), matSofa);
        backShell.position.set(0, 0.52, -bh / 2 + 0.09); backShell.castShadow = true;
        inner.add(armL, armR, backShell);

        // Individual plump rounded seat & backrest cushions (Planner 5D signature look!)
        const innerSpan = bw - armW * 2 - 0.02;
        if (it.type === 'sofa-console') {
          const consW = Math.min(0.58, innerSpan * 0.26);
          const sideW = (innerSpan - consW) / 2 - 0.015;
          const seatGeo = this._roundedBoxGeo(sideW, 0.16, bh - 0.16, 0.045);
          const backGeo = this._roundedBoxGeo(sideW - 0.02, 0.34, 0.16, 0.045);
          for (const dir of [-1, 1]) {
            const sx = dir * (consW / 2 + sideW / 2 + 0.01);
            const sc = new THREE.Mesh(seatGeo, matSofa); sc.position.set(sx, 0.35, 0.06); sc.castShadow = true; sc.receiveShadow = true;
            const bc = new THREE.Mesh(backGeo, matSofa); bc.position.set(sx, 0.58, -bh / 2 + 0.23); bc.rotation.x = -0.14; bc.castShadow = true;
            inner.add(sc, bc);
          }
          // Warm oak middle console + recessed ceramic tray + brushed brass decor sphere
          const consBase = new THREE.Mesh(this._roundedBoxGeo(consW, 0.24, bh - 0.04, 0.025), matSofa);
          consBase.position.set(0, 0.31, 0);
          const consTop = new THREE.Mesh(this._roundedBoxGeo(consW + 0.02, 0.045, bh, 0.018), matWood);
          consTop.position.set(0, 0.455, 0); consTop.castShadow = true; consTop.receiveShadow = true;
          const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.02, 24), matCeramic);
          tray.position.set(0, 0.488, 0.04);
          const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 18), matBrass);
          sphere.position.set(0.03, 0.545, 0.03);
          const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.12, 16), matTerra);
          vase.position.set(-0.04, 0.55, 0.05);
          inner.add(consBase, consTop, tray, sphere, vase);
        } else {
          const count = bw >= 2.1 ? 3 : 2;
          const cw = innerSpan / count - 0.014;
          const seatGeo = this._roundedBoxGeo(cw, 0.16, bh - 0.16, 0.045);
          const backGeo = this._roundedBoxGeo(cw - 0.02, 0.34, 0.16, 0.045);
          for (let ci = 0; ci < count; ci++) {
            const sx = -innerSpan / 2 + (ci + 0.5) * (innerSpan / count);
            const sc = new THREE.Mesh(seatGeo, matSofa); sc.position.set(sx, 0.35, 0.06); sc.castShadow = true; sc.receiveShadow = true;
            const bc = new THREE.Mesh(backGeo, matSofa); bc.position.set(sx, 0.58, -bh / 2 + 0.23); bc.rotation.x = -0.14; bc.castShadow = true;
            inner.add(sc, bc);
          }
        }
        // Soft sculpted terracotta throw pillows
        const pilGeo = this._roundedBoxGeo(0.36, 0.34, 0.11, 0.045);
        for (const px of [-bw * 0.32, bw * 0.32]) {
          const pil = new THREE.Mesh(pilGeo, matTerra);
          pil.position.set(px, 0.57, -bh * 0.14); pil.rotation.x = -0.24; pil.rotation.y = px < 0 ? 0.22 : -0.22; pil.castShadow = true;
          inner.add(pil);
        }
        grp.add(inner);
      } else if (it.type === 'armchair') {
        const seat = new THREE.Mesh(this._roundedBoxGeo(it.w - 0.12, 0.16, it.h - 0.12, 0.045), matTerra);
        seat.position.set(0, 0.36, 0.03); seat.castShadow = true; seat.receiveShadow = true;
        const back = new THREE.Mesh(this._roundedBoxGeo(it.w - 0.14, 0.42, 0.14, 0.045), matTerra);
        back.position.set(0, 0.59, -it.h * 0.31); back.rotation.x = -0.20; back.castShadow = true;
        const cush = new THREE.Mesh(this._roundedBoxGeo(0.38, 0.28, 0.11, 0.045), matSofa);
        cush.position.set(0, 0.55, -it.h * 0.18); cush.rotation.x = -0.22; cush.castShadow = true;
        for (const sx of [-it.w / 2 + 0.045, it.w / 2 - 0.045]) {
          const arm = new THREE.Mesh(this._roundedBoxGeo(0.055, 0.045, it.h - 0.04, 0.015), matWoodDark);
          arm.position.set(sx, 0.57, 0); arm.rotation.x = 0.07; arm.castShadow = true;
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, it.h - 0.14), matWoodDark);
          rail.position.set(sx, 0.26, 0);
          const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.014, 0.58, 12), matWoodDark);
          legF.position.set(sx, 0.29, it.h / 2 - 0.07); legF.rotation.x = -0.06; legF.castShadow = true;
          const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.014, 0.58, 12), matWoodDark);
          legB.position.set(sx, 0.29, -it.h / 2 + 0.07); legB.rotation.x = 0.08; legB.castShadow = true;
          grp.add(arm, rail, legF, legB);
        }
        grp.add(seat, back, cush);
      } else if (it.type === 'coffee') {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.33, 0.30, 32), matTerra);
        drum.position.set(-0.22, 0.16, 0.04); drum.castShadow = true; drum.receiveShadow = true;
        const drumTop = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.04, 32), matWood);
        drumTop.position.set(-0.22, 0.33, 0.04); drumTop.castShadow = true; drumTop.receiveShadow = true;
        const tallTop = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.38, 0.04, 32), matWood);
        tallTop.position.set(0.24, 0.42, -0.04); tallTop.castShadow = true; tallTop.receiveShadow = true;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 12, 32), matBrass);
        ring.rotation.x = Math.PI / 2; ring.position.set(0.24, 0.02, -0.04);
        for (const a of [0, 2.1, 4.2]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.40, 10), matBrass);
          post.position.set(0.24 + Math.cos(a) * 0.33, 0.21, -0.04 + Math.sin(a) * 0.33);
          grp.add(post);
        }
        // Coffee table styling: art book + sculptural ceramic vase
        const book = new THREE.Mesh(this._roundedBoxGeo(0.24, 0.032, 0.18, 0.008), matCeramic);
        book.position.set(-0.20, 0.365, 0.05); book.rotation.y = 0.22;
        const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.072, 0.21, 20), matCeramic);
        vase.position.set(0.26, 0.545, -0.05); vase.castShadow = true;
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.05, 0.05, 20), matBrass);
        bowl.position.set(0.14, 0.465, 0.06);
        grp.add(drum, drumTop, tallTop, ring, book, vase, bowl);
      } else if (it.type === 'dining') {
        const horiz = it.w >= it.h;
        const bw = horiz ? it.w : it.h, bh = horiz ? it.h : it.w;
        const inner = new THREE.Group();
        if (!horiz) inner.rotation.y = Math.PI / 2;
        const top = new THREE.Mesh(this._roundedBoxGeo(bw, 0.05, bh, 0.05), matWood);
        top.position.y = 0.75; top.castShadow = true; top.receiveShadow = true;
        const apron = new THREE.Mesh(this._roundedBoxGeo(bw - 0.18, 0.05, bh - 0.18, 0.02), matWoodDark);
        apron.position.y = 0.705;
        // Minimalist ceramic centerpiece bowl
        const centerBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.09, 0.075, 24), matCeramic);
        centerBowl.position.set(0, 0.81, 0); centerBowl.castShadow = true;
        inner.add(top, apron, centerBowl);
        for (const lx of [-bw / 2 + 0.13, bw / 2 - 0.13]) for (const lz of [-bh / 2 + 0.12, bh / 2 - 0.12]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.018, 0.73, 12), matWoodDark);
          leg.position.set(lx, 0.365, lz); leg.castShadow = true; inner.add(leg);
        }
        const chairSeatGeo = this._roundedBoxGeo(0.43, 0.06, 0.41, 0.035);
        const chairBackGeo = this._roundedBoxGeo(0.42, 0.34, 0.055, 0.03);
        const addChair = (cx, cz, ry) => {
          const cg = new THREE.Group(); cg.position.set(cx, 0, cz); cg.rotation.y = ry;
          const cs = new THREE.Mesh(chairSeatGeo, matSofa); cs.position.y = 0.45; cs.castShadow = true;
          const cb = new THREE.Mesh(chairBackGeo, matSofa); cb.position.set(0, 0.67, -0.175); cb.rotation.x = -0.10; cb.castShadow = true;
          for (const lx of [-0.16, 0.16]) for (const lz of [-0.16, 0.16]) {
            const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.010, 0.44, 10), matWoodDark);
            cl.position.set(lx, 0.22, lz); cg.add(cl);
          }
          cg.add(cs, cb); inner.add(cg);
        };
        for (const cx of [-bw * 0.32, 0, bw * 0.32]) { addChair(cx, -bh / 2 - 0.23, 0); addChair(cx, bh / 2 + 0.23, Math.PI); }
        addChair(-bw / 2 - 0.23, 0, Math.PI / 2); addChair(bw / 2 + 0.23, 0, -Math.PI / 2);
        grp.add(inner);
      } else if (it.type === 'island') {
        // Toe-kick plinth + clean architectural island body + beveled oak counter top
        const kick = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.56, 0.09, it.h - 0.08), matFrame);
        kick.position.set(-it.w * 0.18, 0.045, 0);
        const base = new THREE.Mesh(this._roundedBoxGeo(it.w * 0.62, 0.79, it.h - 0.02, 0.015), matCreamCab);
        base.position.set(-it.w * 0.18, 0.485, 0); base.castShadow = true; base.receiveShadow = true;
        const top = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.055, it.h, 0.018), matWood);
        top.position.set(0, 0.905, 0); top.castShadow = true; top.receiveShadow = true;
        grp.add(kick, base, top);
      } else if (it.type === 'stool') {
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.175, 0.065, 24), matTerra); seat.position.y = 0.66; seat.castShadow = true;
        const back = new THREE.Mesh(this._roundedBoxGeo(0.32, 0.17, 0.05, 0.02), matTerra); back.position.set(0.145, 0.77, 0); back.rotation.y = Math.PI / 2; back.castShadow = true;
        const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.008, 8, 24), matBrass);
        footRing.rotation.x = Math.PI / 2; footRing.position.y = 0.22;
        for (const a of [0.7, 2.3, 3.9, 5.5]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.011, 0.64, 10), matWoodDark);
          leg.position.set(Math.cos(a) * 0.14, 0.32, Math.sin(a) * 0.14); grp.add(leg);
        }
        grp.add(seat, back, footRing);
      } else if (it.type === 'tv') {
        // Floating architectural slatted-wood media console + slim OLED TV
        const cons = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.30, it.h, 0.02), matCreamCab); cons.position.y = 0.42; cons.castShadow = true; cons.receiveShadow = true;
        const consTop = new THREE.Mesh(this._roundedBoxGeo(it.w + 0.01, 0.038, it.h + 0.01, 0.012), matWood); consTop.position.y = 0.585;
        const bezel = new THREE.Mesh(this._roundedBoxGeo(Math.min(it.w * 0.76, 1.64), 0.96, 0.032, 0.01), matFrame);
        bezel.position.set(0, 1.38, it.h * 0.35); bezel.castShadow = true;
        const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(Math.min(it.w * 0.74, 1.60), 0.92, 0.036), new THREE.MeshPhysicalMaterial({ color: 0x0b0e13, roughness: 0.08, metalness: 0.25, clearcoat: 0.9 }));
        tvScreen.position.set(0, 1.38, it.h * 0.35);
        const v1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, 0.24, 18), matCeramic); v1.position.set(-it.w * 0.38, 0.72, 0); v1.castShadow = true;
        const v2 = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.055, 0.17, 18), matBrass); v2.position.set(it.w * 0.38, 0.69, 0);
        grp.add(cons, consTop, bezel, tvScreen, v1, v2);
      } else if (it.type === 'cabinet') {
        const kick = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.02, 0.09, it.h - 0.04), matFrame); kick.position.y = 0.045;
        const low = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.79, it.h), matCreamCab); low.position.y = 0.485; low.castShadow = true; low.receiveShadow = true;
        const cnt = new THREE.Mesh(this._roundedBoxGeo(it.w + 0.01, 0.04, it.h + 0.01, 0.01), matWood); cnt.position.y = 0.90;
        const mid = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.74, it.h * 0.56), matWood); mid.position.y = 1.90; mid.castShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.65, it.h * 0.85), matCreamCab); top.position.y = 2.60;
        grp.add(kick, low, cnt, mid, top);
        if (it.id === 'cab-stove') {
          const bsp = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.65, 0.03), matMarble);
          bsp.position.set(0, 1.24, it.h / 2 - 0.02);
          const hob = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.018, 0.48), new THREE.MeshPhysicalMaterial({ color: 0x111418, roughness: 0.10, clearcoat: 0.8 }));
          hob.position.set(-it.w * 0.22, 0.928, 0);
          const sink = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.018, 0.46), matSteel);
          sink.position.set(it.w * 0.22, 0.928, 0);
          // Sleek brushed steel gooseneck faucet
          const faucetPole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.28, 10), matSteel);
          faucetPole.position.set(it.w * 0.22, 1.06, 0.22);
          const faucetArc = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 8, 16, Math.PI), matSteel);
          faucetArc.position.set(it.w * 0.22, 1.20, 0.14); faucetArc.rotation.y = Math.PI / 2;
          grp.add(bsp, hob, sink, faucetPole, faucetArc);
        } else if (it.id === 'cab-right') {
          const fridge = new THREE.Mesh(this._roundedBoxGeo(it.w + 0.04, 1.96, 0.92, 0.02), matSteel);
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
        // Coohom-style Polished Porcelain Floor Window Reflection + Warm Sunlight Floor Shaft!
        const reflTex = this._makeWindowReflectionTexture(panels);
        const reflDepth = it.type === 'window-terrace' ? 2.4 : 1.75;
        const reflPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(reflDepth, it.h * 0.96),
          new THREE.MeshBasicMaterial({ map: reflTex, transparent: true, opacity: 0.72, depthWrite: false })
        );
        reflPlane.rotation.x = -Math.PI / 2;
        reflPlane.position.set(-reflDepth * 0.55, 0.005, 0);
        const sunPatch = new THREE.Mesh(
          new THREE.PlaneGeometry(reflDepth * 1.15, it.h * 0.82),
          new THREE.MeshBasicMaterial({ color: 0xfff5dc, transparent: true, opacity: 0.14, depthWrite: false })
        );
        sunPatch.rotation.x = -Math.PI / 2;
        sunPatch.position.set(-reflDepth * 0.85, 0.004, 0.18);
        grp.add(reflPlane, sunPatch);
      } else if (it.type === 'door') {
        const leaf = Math.max(it.w, it.h, 0.75);
        const doorH = 2.15;
        // Rich architectural contrast: warm walnut/taupe frame + warm satin-sand door leaf + matte-black handle!
        const matDoorFrame = new THREE.MeshStandardMaterial({ map: woodDarkTex, roughness: 0.48, envMapIntensity: 0.45 });
        const matDoorLeaf = new THREE.MeshStandardMaterial({ color: 0xd9d1c5, roughness: 0.48, envMapIntensity: 0.32 });
        const matDoorRecess = new THREE.MeshStandardMaterial({ color: 0xc9bfb1, roughness: 0.55, envMapIntensity: 0.25 });
        const matHandle = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.28, metalness: 0.75 });
        // Doorway frame posts + lintel
        const postL = new THREE.Mesh(new THREE.BoxGeometry(0.065, doorH + 0.05, 0.19), matDoorFrame);
        postL.position.set(-leaf / 2 - 0.032, (doorH + 0.05) / 2, 0);
        const postR = postL.clone(); postR.position.x = leaf / 2 + 0.032;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(leaf + 0.13, 0.065, 0.19), matDoorFrame);
        lintel.position.set(0, doorH + 0.032, 0);
        grp.add(postL, postR, lintel);

        // Hinged pivot group for interactive open/close
        const doorPivot = new THREE.Group();
        doorPivot.position.set(-leaf / 2, 0, 0);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(leaf, doorH, 0.045), matDoorLeaf);
        panel.position.set(leaf / 2, doorH / 2, 0); panel.castShadow = true; panel.receiveShadow = true;
        // Subtle architectural recessed molding panel
        const trim = new THREE.Mesh(new THREE.BoxGeometry(leaf * 0.70, doorH * 0.80, 0.052), matDoorRecess);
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
        // Planner 5D-style ceramic planter + wooden stand + layered fiddle-leaf botanical stems
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.36, 24), matCeramic);
        pot.position.y = 0.22; pot.castShadow = true; pot.receiveShadow = true;
        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 18), matWoodDark);
        soil.position.y = 0.39;
        for (const a of [0, 2.09, 4.18]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.010, 0.26, 8), matWood);
          leg.position.set(Math.cos(a) * 0.16, 0.13, Math.sin(a) * 0.16); grp.add(leg);
        }
        const matLeafDark = new THREE.MeshStandardMaterial({ color: 0x2d5e3e, roughness: 0.62 });
        const matLeafLite = new THREE.MeshStandardMaterial({ color: 0x457d56, roughness: 0.58 });
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.72, 8), matWoodDark);
        stem.position.y = 0.72; grp.add(stem);
        const leafGeo = new THREE.SphereGeometry(0.14, 10, 8);
        leafGeo.scale(1.0, 0.22, 1.55);
        for (let li = 0; li < 9; li++) {
          const ang = li * 2.399;
          const hOff = 0.54 + li * 0.072;
          const rad = 0.11 + (li % 3) * 0.05;
          const leaf = new THREE.Mesh(leafGeo, li % 2 === 0 ? matLeafDark : matLeafLite);
          leaf.position.set(Math.cos(ang) * rad, hOff, Math.sin(ang) * rad);
          leaf.rotation.set(0.35, -ang, 0.18);
          leaf.castShadow = true;
          grp.add(leaf);
        }
        grp.add(pot, soil);
      } else if (it.type === 'lamp') {
        // Sleek brushed brass architectural floor lamp with warm glowing linen shade
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.03, 24), matCeramic); base.position.y = 0.015;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 1.48, 12), matBrass); pole.position.y = 0.76; pole.castShadow = true;
        const shade = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.23, 0.30, 24, 1, true),
          new THREE.MeshStandardMaterial({ color: 0xfbf4e4, emissive: 0xffd28a, emissiveIntensity: 0.42, roughness: 0.85, side: THREE.DoubleSide })
        );
        shade.position.y = 1.52; shade.castShadow = true;
        grp.add(base, pole, shade);
      } else if (it.type === 'console') {
        // Fluted wood console / sideboard on slender brass-tipped legs
        const body = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.42, it.h, 0.02), matWood); body.position.y = 0.56; body.castShadow = true; body.receiveShadow = true;
        const top = new THREE.Mesh(this._roundedBoxGeo(it.w + 0.02, 0.035, it.h + 0.02, 0.012), matCeramic); top.position.y = 0.79;
        for (const lx of [-it.w / 2 + 0.08, it.w / 2 - 0.08]) for (const lz of [-it.h / 2 + 0.06, it.h / 2 - 0.06]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.35, 10), matWoodDark);
          leg.position.set(lx, 0.175, lz); grp.add(leg);
        }
        const vDec = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 0.22, 16), matTerra); vDec.position.set(-it.w * 0.25, 0.91, 0);
        grp.add(body, top, vDec);
      } else if (it.type === 'column') {
        const col = new THREE.Mesh(new THREE.BoxGeometry(it.w, ch, it.h), matWall); col.position.y = ch / 2; col.castShadow = true; grp.add(col);
      } else if (it.type === 'bed' || it.type === 'bed-single') {
        // Planner 5D luxury bedroom set: oak platform + rounded plush mattress + folded throw + tufted headboard + pillows
        const base = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.24, it.h, 0.025), matWood); base.position.y = 0.16; base.castShadow = true; base.receiveShadow = true;
        for (const lx of [-it.w / 2 + 0.10, it.w / 2 - 0.10]) for (const lz of [-it.h / 2 + 0.10, it.h / 2 - 0.10]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.08, 10), matWoodDark);
          leg.position.set(lx, 0.04, lz); grp.add(leg);
        }
        const mattress = new THREE.Mesh(this._roundedBoxGeo(it.w - 0.06, 0.22, it.h - 0.08, 0.045), matCeramic);
        mattress.position.y = 0.38; mattress.castShadow = true; mattress.receiveShadow = true;
        const duvet = new THREE.Mesh(this._roundedBoxGeo(it.w - 0.02, 0.23, it.h * 0.64, 0.05), matSofa);
        duvet.position.set(0, 0.395, it.h * 0.16); duvet.castShadow = true; duvet.receiveShadow = true;
        const throwBlanket = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.24, it.h * 0.22, 0.04), matTerra);
        throwBlanket.position.set(0, 0.402, it.h * 0.36); throwBlanket.castShadow = true;
        const head = new THREE.Mesh(this._roundedBoxGeo(it.w + 0.06, 1.12, 0.11, 0.035), matWoodDark);
        head.position.set(0, 0.58, -it.h / 2 + 0.055); head.castShadow = true;
        const headPad = new THREE.Mesh(this._roundedBoxGeo(it.w - 0.06, 0.72, 0.06, 0.03), matSofa);
        headPad.position.set(0, 0.74, -it.h / 2 + 0.115);
        if (it.type === 'bed-single') {
          const pil = new THREE.Mesh(this._roundedBoxGeo(it.w * 0.62, 0.14, 0.36, 0.05), matCeramic);
          pil.position.set(0, 0.54, -it.h / 2 + 0.33); pil.rotation.x = 0.12; pil.castShadow = true;
          grp.add(pil);
        } else {
          const pilGeo = this._roundedBoxGeo(it.w * 0.38, 0.14, 0.36, 0.05);
          const pil1 = new THREE.Mesh(pilGeo, matCeramic); pil1.position.set(-it.w * 0.23, 0.54, -it.h / 2 + 0.33); pil1.rotation.x = 0.12; pil1.castShadow = true;
          const pil2 = pil1.clone(); pil2.position.x = it.w * 0.23;
          grp.add(pil1, pil2);
        }
        grp.add(base, mattress, duvet, throwBlanket, head, headPad);
      } else if (it.type === 'sofa-l') {
        // Modern L-shaped sectional sofa (main horizontal run + chaise lounge!)
        const mainD = Math.min(0.92, it.h * 0.5);
        const chaiseW = Math.min(0.95, it.w * 0.38);
        const sMain = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.30, mainD, 0.04), matSofa);
        sMain.position.set(0, 0.25, -it.h / 2 + mainD / 2); sMain.castShadow = true; sMain.receiveShadow = true;
        const bMain = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.44, 0.20, 0.04), matSofa);
        bMain.position.set(0, 0.54, -it.h / 2 + 0.11); bMain.castShadow = true;
        const sChaise = new THREE.Mesh(this._roundedBoxGeo(chaiseW, 0.30, it.h - mainD + 0.08, 0.04), matSofa);
        sChaise.position.set(it.w / 2 - chaiseW / 2, 0.25, mainD / 2 - 0.04); sChaise.castShadow = true; sChaise.receiveShadow = true;
        const armL = new THREE.Mesh(this._roundedBoxGeo(0.18, 0.36, mainD, 0.04), matSofa);
        armL.position.set(-it.w / 2 + 0.09, 0.42, -it.h / 2 + mainD / 2); armL.castShadow = true;
        const pil1 = new THREE.Mesh(this._roundedBoxGeo(0.36, 0.34, 0.11, 0.04), matTerra);
        pil1.position.set(-it.w * 0.28, 0.56, -it.h / 2 + 0.26); pil1.rotation.x = -0.22;
        const pil2 = pil1.clone(); pil2.position.x = it.w * 0.25;
        grp.add(sMain, bMain, sChaise, armL, pil1, pil2);
      } else if (it.type === 'wardrobe') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(it.w, 2.35, it.h), matCreamCab);
        body.position.y = 1.175; body.castShadow = true; body.receiveShadow = true;
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.015, 2.28, it.h + 0.01), matFrame);
        seam.position.y = 1.175;
        const hL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.55, 0.03), matWoodDark); hL.position.set(-0.08, 1.15, it.h / 2 + 0.015);
        const hR = hL.clone(); hR.position.x = 0.08;
        grp.add(body, seam, hL, hR);
      } else if (it.type === 'desk') {
        const top = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.045, it.h, 0.015), matWood);
        top.position.y = 0.74; top.castShadow = true; top.receiveShadow = true;
        for (const lx of [-it.w / 2 + 0.07, it.w / 2 - 0.07]) for (const lz of [-it.h / 2 + 0.07, it.h / 2 - 0.07]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.72, 10), matFrame);
          leg.position.set(lx, 0.36, lz); grp.add(leg);
        }
        const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.025), matFrame);
        monitor.position.set(0, 1.02, -it.h * 0.22);
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.04), matSteel);
        stand.position.set(0, 0.82, -it.h * 0.22);
        const chairSeat = new THREE.Mesh(this._roundedBoxGeo(0.46, 0.06, 0.44, 0.03), matTerra);
        chairSeat.position.set(0, 0.46, it.h * 0.42); chairSeat.castShadow = true;
        const chairBack = new THREE.Mesh(this._roundedBoxGeo(0.44, 0.38, 0.05, 0.03), matTerra);
        chairBack.position.set(0, 0.68, it.h * 0.62);
        const chairPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 10), matFrame);
        chairPole.position.set(0, 0.22, it.h * 0.42);
        grp.add(top, monitor, stand, chairSeat, chairBack, chairPole);
      } else if (it.type === 'bookshelf') {
        const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.05, it.h), matWoodDark); sideL.position.set(-it.w / 2 + 0.02, 1.025, 0);
        const sideR = sideL.clone(); sideR.position.x = it.w / 2 - 0.02;
        grp.add(sideL, sideR);
        for (let sh = 0; sh < 5; sh++) {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.035, it.h), matWood);
          shelf.position.y = 0.12 + sh * 0.46; shelf.castShadow = true; grp.add(shelf);
          if (sh > 0 && sh < 4) {
            const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, it.h * 0.65), matTerra); b1.position.set(-it.w * 0.22, 0.27 + sh * 0.46, 0);
            const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, it.h * 0.65), matCeramic); b2.position.set(it.w * 0.18, 0.25 + sh * 0.46, 0);
            grp.add(b1, b2);
          }
        }
      } else if (it.type === 'fireplace') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(it.w, 1.05, it.h), matFrame); body.position.y = 0.525; body.castShadow = true;
        const hearth = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.72, 0.34, 0.06), new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff5a1f, emissiveIntensity: 1.3 }));
        hearth.position.set(0, 0.48, it.h / 2 - 0.02);
        const mantel = new THREE.Mesh(new THREE.BoxGeometry(it.w + 0.08, 0.06, it.h + 0.06), matWood); mantel.position.y = 1.08;
        grp.add(body, hearth, mantel);
      } else if (it.type === 'fridge') {
        const body = new THREE.Mesh(this._roundedBoxGeo(it.w, 1.98, it.h, 0.025), matSteel); body.position.y = 0.99; body.castShadow = true;
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.015, 1.92, 0.02), matFrame); seam.position.set(0, 0.99, it.h / 2 + 0.005);
        grp.add(body, seam);
      } else if (it.type === 'vanity') {
        const cab = new THREE.Mesh(this._roundedBoxGeo(it.w, 0.48, it.h, 0.02), matWood); cab.position.y = 0.60; cab.castShadow = true;
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.16, 0.12, 22), matCeramic); basin.position.set(0, 0.90, 0.02);
        const mir = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 28), matGlass);
        mir.rotation.x = Math.PI / 2; mir.position.set(0, 1.50, -it.h / 2 + 0.03);
        const mirRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.015, 8, 28), matBrass);
        mirRing.position.set(0, 1.50, -it.h / 2 + 0.04);
        grp.add(cab, basin, mir, mirRing);
      } else if (it.type === 'toilet') {
        const tank = new THREE.Mesh(this._roundedBoxGeo(it.w * 0.9, 0.72, 0.18, 0.03), matCeramic); tank.position.set(0, 0.42, -it.h / 2 + 0.10);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(it.w * 0.44, it.w * 0.32, 0.40, 20), matCeramic); bowl.position.set(0, 0.20, 0.08); bowl.castShadow = true;
        grp.add(tank, bowl);
      } else if (it.type === 'shower') {
        const tray = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.06, it.h), matCeramic); tray.position.y = 0.03;
        const g1 = new THREE.Mesh(new THREE.BoxGeometry(it.w, 2.15, 0.04), matSmoked); g1.position.set(0, 1.10, it.h / 2 - 0.02);
        const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.15, it.h), matSmoked); g2.position.set(it.w / 2 - 0.02, 1.10, 0);
        const head = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), matSteel); head.position.set(0, 2.15, -it.h * 0.2);
        grp.add(tray, g1, g2, head);
      } else if (it.type === 'mirror') {
        const frame = new THREE.Mesh(this._roundedBoxGeo(it.w, 1.75, 0.05, 0.02), matBrass); frame.position.y = 0.90; frame.castShadow = true;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(it.w - 0.07, 1.66, 0.06), matGlass); pane.position.y = 0.90;
        grp.add(frame, pane);
      } else if (it.type === 'bbq') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.88, it.h), matFrame); base.position.y = 0.44; base.castShadow = true;
        const grill = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.56, 0.06, it.h * 0.72), matSteel); grill.position.set(-it.w * 0.12, 0.91, 0);
        const ember = new THREE.Mesh(new THREE.BoxGeometry(it.w * 0.50, 0.02, it.h * 0.60), new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff4500, emissiveIntensity: 1.1 }));
        ember.position.set(-it.w * 0.12, 0.94, 0);
        grp.add(base, grill, ember);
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

      if (!it.type.startsWith('zone-') && !it.type.startsWith('window')) {
        this.itemGroups.set(it.id, grp);
        if (['sofa', 'sofa-console', 'armchair', 'coffee', 'dining', 'island', 'stool', 'tv', 'cabinet', 'bed', 'plant', 'lamp', 'console'].includes(it.type)) {
          this._addContactShadow(grp, it.w, it.h);
        }
      }
      this.sceneGroup.add(grp);
    }
    this._updateSelectionRing();
    this.requestRender(500);
  }
}
