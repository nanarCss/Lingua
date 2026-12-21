import * as T from '../../vendor/three/three.module.js';
import { OrbitControls } from '../../vendor/three/OrbitControls.js';
import { WORLD_DESTINATIONS, animationAngles, rad } from './animations.js';

export class World3DViewer {
  constructor(container) {
    this.container = container;
    this.mode = 'world';
    this.night = false;
    this.animated = true;
    this.celebrating = false;
    this.langCode = 'pt';
    this.city = 'Brésil';
    this.region = 'all';
    this.completedCount = 0;
    this.skinColor = '#b8896d';
    this.shirtColor = '#50685c';
    this.hairColor = '#2c221e';
    this.equipped = { body: 'T-shirt', legs: 'Pantalon', feet: 'Baskets' };
    this.animIndex = 0;
    this.celebrationIndex = 3; // Bellingham by default
    this.rig = {};
    this.thumbCache = new Map();
    this.initialized = false;
    this.actors = [];
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;
    try {
      this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      this.container.textContent = 'WebGL indisponible sur ce navigateur.';
      return;
    }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.container.replaceChildren(this.renderer.domElement);

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(42, 1, 0.1, 140);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2.05;

    this.ambient = new T.HemisphereLight(0xdceeff, 0x8b8170, 2.1);
    this.sun = new T.DirectionalLight(0xffe6c4, 3);
    this.sun.position.set(-16, 28, 14);
    this.sun.castShadow = true;
    this.scene.add(this.ambient, this.sun);

    this.group = new T.Group();
    this.scene.add(this.group);

    this.miniScene = new T.Scene();
    this.miniScene.add(new T.HemisphereLight(0xffffff, 0x89917b, 2.4));
    const ml = new T.DirectionalLight(0xffffff, 3);
    ml.position.set(3, 6, 5);
    this.miniScene.add(ml);
    this.miniCam = new T.PerspectiveCamera(36, 1, 0.1, 50);
    this.miniCam.position.set(3, 2.5, 4);
    this.miniCam.lookAt(0, 0.65, 0);
    this.miniRoot = new T.Group();
    this.miniScene.add(this.miniRoot);

    this.applyLighting();
    this.rebuild(true);
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.renderer.setAnimationLoop((ms) => {
      const t = ms * 0.001;
      if (this.animated) {
        for (const fn of this.actors) fn(t);
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  resize() {
    if (!this.renderer) return;
    const w = this.container.clientWidth || 640;
    const h = this.container.clientHeight || 360;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applyLighting() {
    if (!this.scene) return;
    const dayBg = this.langCode === 'ja' ? 0xffffff : 0xb4ccd3;
    this.scene.background = new T.Color(this.night ? 0x172638 : dayBg);
    this.ambient.intensity = this.night ? 0.75 : 2.1;
    this.sun.intensity = this.night ? 0.65 : 3;
  }

  recenter() {
    if (!this.camera || !this.controls) return;
    if (this.mode === 'world') {
      const dest = WORLD_DESTINATIONS[this.langCode];
      if (this.langCode === 'pt' && this.region !== 'all' && dest?.regions?.[this.region]) {
        const rg = dest.regions[this.region];
        this.camera.position.set(rg.x + 8, 7.5, rg.z + 10);
        this.controls.target.set(rg.x, 1, rg.z);
      } else {
        this.camera.position.set(16, 13, 20);
        this.controls.target.set(0, 1.2, 0);
      }
    } else {
      this.camera.position.set(3.4, 2.5, 5.8);
      this.controls.target.set(0, 1.5, 0);
    }
    this.controls.update();
  }

  rebuild(shouldRecenter = false) {
    if (!this.scene) return;
    this.actors = [];
    this.rig = {};
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    this.scene.remove(this.group);
    this.group = new T.Group();
    this.scene.add(this.group);
    this.applyLighting();

    if (this.mode === 'world') {
      this.buildCityScene();
    } else {
      this.buildAvatar();
    }
    if (shouldRecenter) this.recenter();
    else this.controls.update();
  }

  mesh(geo, color, x, y, z, parent = this.group) {
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: 0.78 }));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  box(parent, x, y, z, w, h, d, color) {
    return this.mesh(new T.BoxGeometry(w, h, d), color, x, y + h / 2, z, parent);
  }

  ell(parent, x, y, z, rx, ry, rz, color) {
    const m = this.mesh(new T.SphereGeometry(1, 24, 16), color, x, y, z, parent);
    m.scale.set(rx, ry, rz);
    return m;
  }

  limb(a, b, r1, r2, color, parent = this.group) {
    const v = new T.Vector3(...a);
    const w = new T.Vector3(...b);
    const d = w.clone().sub(v);
    const m = this.mesh(
      new T.CylinderGeometry(r2, r1, d.length(), 16),
      color,
      ...v.clone().add(w).multiplyScalar(0.5).toArray(),
      parent
    );
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    return m;
  }

  buildLandmark(p, type, colOverride = null) {
    const cream = colOverride?.cream ?? 0xe8d9bc;
    const red = colOverride?.red ?? 0xb7483e;
    const blue = colOverride?.blue ?? 0x5293a2;
    const green = colOverride?.green ?? 0x4b7d53;

    this.ell(p, 0, -0.02, 0, 1.1, 0.06, 0.9, 0xd8cdb3);

    if (type === 'church' || type === 'theatre') {
      this.box(p, 0, 0, 0, 1.1, 0.8, 0.8, cream);
      this.box(p, 0, 0.8, 0, 1.2, 0.12, 0.86, red);
      for (const side of [-0.42, 0.42]) {
        this.box(p, side, 0, 0.28, 0.26, 1.2, 0.26, cream);
        this.mesh(new T.ConeGeometry(0.22, 0.42, 8), red, side, 1.4, 0.28, p);
      }
    } else if (type === 'masp') {
      for (const side of [-0.55, 0.55]) this.box(p, side, 0, 0, 0.14, 1.1, 0.72, 0xb73835);
      this.box(p, 0, 0.65, 0, 1.3, 0.5, 0.72, 0x72939c);
      this.box(p, 0, 1.15, 0, 1.45, 0.12, 0.82, 0xb73835);
    } else if (type === 'stadium') {
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        this.box(p, Math.cos(a) * 0.85, 0, Math.sin(a) * 0.65, 0.28, 0.36, 0.28, cream);
      }
      this.box(p, 0, 0.02, 0, 1.1, 0.06, 0.72, green);
    } else if (type === 'lighthouse' || type === 'tower') {
      this.mesh(new T.CylinderGeometry(0.18, 0.28, 1.4, 12), cream, 0, 0.7, 0, p);
      this.box(p, 0, 1.4, 0, 0.42, 0.22, 0.42, 0x30363c);
      this.mesh(new T.ConeGeometry(0.32, 0.28, 12), red, 0, 1.75, 0, p);
    } else if (type === 'cathedral') {
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        this.limb([Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65], [Math.cos(a) * 0.22, 1.25, Math.sin(a) * 0.22], 0.07, 0.03, cream, p);
      }
      this.ell(p, 0, 0.32, 0, 0.48, 0.35, 0.48, blue);
    } else if (type === 'palace') {
      this.box(p, 0, 0, 0, 1.6, 0.55, 0.85, cream);
      this.box(p, 0, 0.55, 0, 1.75, 0.12, 0.95, red);
    } else if (type === 'falls' || type === 'wetland') {
      this.box(p, 0, 0, 0, 1.5, 0.8, 0.75, 0x897b61);
      this.box(p, 0, 0.8, 0, 1.4, 0.05, 0.75, blue);
      this.box(p, 0, 0.04, 0.39, 1.25, 0.78, 0.06, 0xb9e8ee);
    } else if (type === 'bridge' || type === 'bridge_red') {
      const bc = type === 'bridge_red' ? 0xcc0000 : cream;
      this.box(p, 0, 0.4, 0, 1.9, 0.1, 0.36, type === 'bridge_red' ? 0xcc0000 : 0x555d60);
      for (const side of [-0.62, 0.62]) {
        this.box(p, side, 0, 0, 0.1, 1.1, 0.44, bc);
      }
    } else if (type === 'mountain' || type === 'fuji') {
      const mc = type === 'fuji' ? 0xebedf0 : green;
      this.mesh(new T.ConeGeometry(1.1, 1.65, 24), mc, 0, 0.82, 0, p);
      if (type === 'fuji') {
        this.mesh(new T.ConeGeometry(0.42, 0.6, 24), 0xffffff, 0, 1.38, 0, p);
      }
    } else if (type === 'torii') {
      for (const side of [-0.55, 0.55]) {
        this.box(p, side, 0, 0, 0.14, 1.35, 0.14, 0xcc0000);
      }
      this.box(p, 0, 1.0, 0, 1.45, 0.12, 0.14, 0xcc0000);
      this.box(p, 0, 1.32, 0, 1.75, 0.14, 0.18, 0xcc0000);
    } else if (type === 'pagoda') {
      for (let i = 0; i < 5; i++) {
        const w = 1.4 - i * 0.2;
        this.box(p, 0, i * 0.55, 0, w, 0.42, w, 0xffffff);
        this.box(p, 0, i * 0.55 + 0.42, 0, w + 0.3, 0.12, w + 0.3, 0xcc0000);
      }
      this.mesh(new T.CylinderGeometry(0.03, 0.05, 0.6, 8), 0xcc0000, 0, 3.05, 0, p);
    } else if (type === 'zen' || type === 'grove') {
      const foliage = colOverride?.green ?? green;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.25;
        this.limb([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.4], [Math.cos(a) * 0.5, 0.6, Math.sin(a) * 0.4], 0.06, 0.04, 0x7c5e46, p);
        this.ell(p, Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.4, 0.3, 0.38, 0.3, foliage);
      }
    } else {
      // houses / beach / dunes
      const c = type === 'beach' || type === 'dunes' ? 0xe8ce96 : cream;
      this.ell(p, 0, 0.05, 0, 0.9, 0.12, 0.6, c);
      if (type === 'beach') {
        this.ell(p, 0, 0.02, 0.45, 0.85, 0.05, 0.35, blue);
      } else if (type === 'houses') {
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 0.42;
          this.box(p, x, 0, 0, 0.34, 0.48, 0.38, [cream, 0xd78e58, 0x82a9a0][i]);
          this.mesh(new T.ConeGeometry(0.28, 0.22, 4), red, x, 0.58, 0, p).rotation.y = Math.PI / 4;
        }
      }
    }
  }

  buildCityScene() {
    const isJa = this.langCode === 'ja';
    this.box(this.group, 0, -0.5, 0, 26, 0.5, 24, isJa ? 0xf3f4f6 : 0x81977c);
    const dest = WORLD_DESTINATIONS[this.langCode] || WORLD_DESTINATIONS.pt;
    const count = Math.max(1, this.completedCount + 1); // Show starter landmark immediately!

    if (this.langCode === 'pt' && dest.regions && dest.landmarks) {
      for (const [key, rg] of Object.entries(dest.regions)) {
        if (this.region !== 'all' && this.region !== key) continue;
        this.ell(this.group, rg.x, 0.02, rg.z, 3.6, 0.08, 3.2, 0x90a888);
        const stageIdx = dest.stages.findIndex((s) => s[2] === key);
        const prevThreshold = stageIdx > 0 ? dest.stages[stageIdx - 1][1] : 0;
        const localDone = Math.max(key === 'sudeste' ? 1 : 0, count - prevThreshold);
        for (const [at, _name, type, dx, dz] of dest.landmarks[key]) {
          if (localDone < at) continue;
          const p = new T.Group();
          p.position.set(rg.x + dx * 1.15, 0.08, rg.z + dz * 1.15);
          this.group.add(p);
          this.buildLandmark(p, type);
        }
      }
    } else if (Array.isArray(dest.landmarks)) {
      const colOverride = isJa ? { cream: 0xffffff, red: 0xcc0000, green: 0xffffff, blue: 0xe5e7eb } : null;
      if (isJa) {
        // Hinomaru backdrop sun disc in distance
        const sunDisc = this.mesh(new T.CylinderGeometry(2.4, 2.4, 0.14, 48), 0xcc0000, 0, 4.6, -9.5, this.group);
        sunDisc.rotation.x = Math.PI / 2;
      }
      const spacing = 3.8;
      const items = dest.landmarks.filter(([at], idx) => idx === 0 || count >= at);
      items.forEach(([_at, _name, type], idx) => {
        const angle = (idx - (items.length - 1) / 2) * 0.72;
        const p = new T.Group();
        p.position.set(Math.sin(angle) * spacing * 1.3, 0.04, -Math.cos(angle) * 2.5 + idx * 0.4);
        this.group.add(p);
        this.buildLandmark(p, type, colOverride);
      });
    }

    // Animated living explorers walking the plaza
    for (let i = 0; i < Math.min(5, count); i++) {
      const walker = new T.Group();
      this.group.add(walker);
      const shirt = isJa ? (i % 2 ? 0xcc0000 : 0xffffff) : [0x336d9e, 0xe3b44f, 0x00843d][i % 3];
      this.ell(walker, 0, 0.45, 0, 0.09, 0.09, 0.09, 0xb68b68);
      this.ell(walker, 0, 0.28, 0, 0.1, 0.14, 0.07, shirt);
      this.actors.push((t) => {
        const a = t * 0.35 + i * 1.3;
        const r = 3.2 + (i % 2) * 1.4;
        walker.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r);
        walker.rotation.y = -a;
      });
    }
  }

  joint(name, parent, x, y, z) {
    const j = new T.Group();
    j.position.set(x, y, z);
    parent.add(j);
    this.rig[name] = j;
    return j;
  }

  buildAvatar() {
    this.ell(this.group, 0, 0, 0, 1.5, 0.08, 1.5, this.langCode === 'ja' ? 0xf3f4f6 : 0x8ea388);
    const root = this.joint('Racine', this.group, 0, 0, 0);
    const eq = this.equipped || {};
    const bodyItem = (eq.body || 'T-shirt').toLowerCase();
    const legsItem = (eq.legs || 'Pantalon').toLowerCase();
    const torsoColor = bodyItem.includes('kimono')
      ? 0xcc0000
      : bodyItem.includes('maillot du brésil')
      ? 0xfacc15
      : bodyItem.includes('marinière')
      ? 0x1e3a8a
      : bodyItem.includes('veste')
      ? 0x1f2937
      : this.shirtColor;
    const pantsColor = legsItem.includes('short') ? 0x1e293b : 0x34434e;
    const shoeColor = eq.feet ? 0xf8fafc : 0x334155;

    const hip = this.joint('Bassin', root, 0, 1.15, 0);
    this.ell(hip, 0, 0, 0, 0.27, 0.18, 0.17, pantsColor);

    const torso = this.joint('Buste', hip, 0, 0.1, 0);
    this.ell(torso, 0, 0.34, 0, 0.32, 0.41, 0.2, torsoColor);

    if (eq.back) {
      this.box(torso, 0, 0.12, -0.25, 0.42, 0.48, 0.2, 0x3b5266);
    }

    const neck = this.joint('Cou', torso, 0, 0.74, 0);
    this.ell(neck, 0, 0.21, 0, 0.22, 0.25, 0.21, this.skinColor);
    // Hair dome
    this.ell(neck, 0, 0.32, -0.02, 0.23, 0.17, 0.22, this.hairColor);

    // Headgear
    const headItem = (eq.head || '').toLowerCase();
    if (headItem.includes('casquette')) {
      const capColor = headItem.includes('london') ? 0x1e293b : 0x0f172a;
      this.ell(neck, 0, 0.39, 0, 0.24, 0.13, 0.24, capColor);
      this.box(neck, 0, 0.35, 0.22, 0.36, 0.04, 0.22, capColor);
    } else if (headItem.includes('béret')) {
      this.ell(neck, 0, 0.42, 0, 0.27, 0.09, 0.26, 0x1e3a8a);
    } else if (headItem.includes('chapeau')) {
      this.mesh(new T.CylinderGeometry(0.42, 0.42, 0.04, 24), 0xd6b581, 0, 0.38, 0, neck);
      this.mesh(new T.CylinderGeometry(0.18, 0.23, 0.24, 24), 0xd6b581, 0, 0.5, 0, neck);
    }

    // Glasses
    if (eq.eyes) {
      for (const side of [-0.08, 0.08]) {
        this.box(neck, side, 0.2, 0.21, 0.12, 0.07, 0.04, 0x0f172a);
      }
      this.box(neck, 0, 0.22, 0.21, 0.08, 0.02, 0.04, 0x0f172a);
    }

    // Arms (Épaule -> Coude -> Poignet)
    for (const [s, k] of [['G', -1], ['D', 1]]) {
      const sh = this.joint(`Épaule ${s}`, torso, k * 0.4, 0.64, 0);
      this.box(sh, 0, -0.32, 0, 0.16, 0.34, 0.16, torsoColor);
      const el = this.joint(`Coude ${s}`, sh, 0, -0.34, 0);
      this.box(el, 0, -0.28, 0, 0.14, 0.3, 0.14, this.skinColor);
      const wr = this.joint(`Poignet ${s}`, el, 0, -0.3, 0);
      this.ell(wr, 0, -0.05, 0, 0.075, 0.08, 0.075, this.skinColor);
      if (s === 'G' && eq.wrist) {
        this.mesh(new T.CylinderGeometry(0.085, 0.085, 0.06, 16), 0xb45309, 0, 0.03, 0, wr);
      }
    }

    // Legs (Hanche -> Genou -> Cheville)
    for (const [s, k] of [['G', -1], ['D', 1]]) {
      const hi = this.joint(`Hanche ${s}`, hip, k * 0.16, -0.06, 0);
      this.box(hi, 0, -0.45, 0, 0.19, 0.46, 0.19, pantsColor);
      const kn = this.joint(`Genou ${s}`, hi, 0, -0.48, 0);
      const shinColor = legsItem.includes('short') ? this.skinColor : pantsColor;
      this.box(kn, 0, -0.45, 0, 0.16, 0.46, 0.16, shinColor);
      const an = this.joint(`Cheville ${s}`, kn, 0, -0.48, 0);
      this.box(an, 0, -0.1, 0.04, 0.18, 0.12, 0.28, shoeColor);
    }

    this.actors.push((t) => {
      const idx = this.celebrating ? this.celebrationIndex : this.animIndex;
      const poseMap = animationAngles(idx, t);
      for (const [name, jointObj] of Object.entries(this.rig)) {
        const rot = poseMap[name] || [0, 0, 0];
        jointObj.rotation.set(...rot.map(rad));
      }
    });
  }

  renderRewardThumb(name) {
    if (this.thumbCache.has(name)) return this.thumbCache.get(name);
    if (!this.renderer) return '';
    this.miniRoot.clear();
    const p = new T.Group();
    const n = name.toLowerCase();
    const hash = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
    const col = [0x3c7895, 0xb85d45, 0x66956b, 0xc49b50, 0x00843d][hash % 5];

    this.mesh(new T.CylinderGeometry(0.82, 0.88, 0.1, 24), 0xd8cfc0, 0, -0.05, 0, p);

    if (/daruma/.test(n)) {
      this.ell(p, 0, 0.55, 0, 0.45, 0.52, 0.4, 0xcc0000);
      this.ell(p, 0, 0.68, 0.32, 0.3, 0.24, 0.1, 0xffffff);
    } else if (/maneki/.test(n)) {
      this.ell(p, 0, 0.5, 0, 0.38, 0.45, 0.34, 0xffffff);
      this.ell(p, 0, 0.92, 0, 0.3, 0.27, 0.27, 0xffffff);
      this.box(p, 0, 0.45, 0.32, 0.22, 0.28, 0.06, 0xcc0000);
    } else if (/origami/.test(n)) {
      this.box(p, 0, 0.35, 0, 0.45, 0.35, 0.35, 0xffffff);
      this.box(p, -0.45, 0.5, 0, 0.45, 0.05, 0.35, 0xcc0000);
      this.box(p, 0.45, 0.5, 0, 0.45, 0.05, 0.35, 0xcc0000);
    } else if (/pinceau|calligraphie|pierre/.test(n)) {
      this.mesh(new T.CylinderGeometry(0.06, 0.08, 1.3, 12), 0x7c5e46, 0, 0.65, 0, p);
      this.mesh(new T.ConeGeometry(0.11, 0.3, 12), 0x111827, 0, 1.4, 0, p);
    } else if (/éventail/.test(n)) {
      for (let i = 0; i < 9; i++) {
        const a = -0.9 + i * 0.22;
        const bar = this.box(p, Math.sin(a) * 0.48, 0.2 + Math.cos(a) * 0.45, 0, 0.12, 0.45, 0.03, 0xcc0000);
        bar.rotation.z = -a;
      }
    } else if (/casquette|béret/.test(n)) {
      this.ell(p, 0, 0.45, 0, 0.48, 0.24, 0.48, col);
      this.box(p, 0, 0.36, 0.4, 0.62, 0.06, 0.34, col);
    } else if (/chapeau/.test(n)) {
      this.mesh(new T.CylinderGeometry(0.62, 0.62, 0.06, 24), 0xd6b581, 0, 0.25, 0, p);
      this.mesh(new T.CylinderGeometry(0.28, 0.36, 0.46, 24), 0xd6b581, 0, 0.48, 0, p);
    } else if (/sac/.test(n)) {
      this.box(p, 0, 0.1, 0, 0.62, 0.72, 0.38, col);
      this.box(p, 0, 0.16, 0.22, 0.44, 0.32, 0.14, 0x9c7653);
    } else if (/montre/.test(n)) {
      this.mesh(new T.TorusGeometry(0.36, 0.08, 12, 24), 0x594637, 0, 0.5, 0, p);
      this.mesh(new T.CylinderGeometry(0.22, 0.22, 0.08, 24), 0xb9bfc4, 0, 0.84, 0, p).rotation.x = Math.PI / 2;
    } else if (/lunettes/.test(n)) {
      for (const x of [-0.28, 0.28]) this.box(p, x, 0.4, 0, 0.38, 0.24, 0.06, 0x1e293b);
      this.box(p, 0, 0.48, 0, 0.22, 0.05, 0.06, 0x1e293b);
    } else if (/kimono|sweat|veste|t-shirt|maillot|marinière/.test(n)) {
      const c = /kimono/.test(n) ? 0xcc0000 : /brésil/.test(n) ? 0xfacc15 : col;
      this.box(p, 0, 0.2, 0, 0.68, 0.8, 0.26, c);
      this.box(p, -0.46, 0.55, 0, 0.26, 0.35, 0.22, c);
      this.box(p, 0.46, 0.55, 0, 0.26, 0.35, 0.22, c);
    } else {
      this.box(p, 0, 0.15, 0, 0.58, 0.62, 0.36, col);
      this.box(p, 0, 0.77, 0, 0.62, 0.08, 0.4, 0xe5d6b7);
    }

    this.miniRoot.add(p);
    this.miniRoot.rotation.y = 0.5;
    const prevTarget = this.renderer.getRenderTarget();
    const rt = new T.WebGLRenderTarget(160, 160);
    this.renderer.setRenderTarget(rt);
    this.renderer.setSize(160, 160, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.miniScene, this.miniCam);
    const pixels = new Uint8Array(160 * 160 * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, 160, 160, pixels);
    this.renderer.setRenderTarget(prevTarget);
    rt.dispose();
    this.resize();

    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(160, 160);
    for (let y = 0; y < 160; y++) {
      const src = (159 - y) * 160 * 4;
      img.data.set(pixels.subarray(src, src + 160 * 4), y * 160 * 4);
    }
    ctx.putImageData(img, 0, 0);
    const url = c.toDataURL();
    this.thumbCache.set(name, url);
    return url;
  }
}
