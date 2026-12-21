import * as T from '../../vendor/three/three.module.js';
import { OrbitControls } from '../../vendor/three/OrbitControls.js';

export class World3DViewer {
  constructor(container) {
    this.container = container;
    this.mode = 'avatar';
    this.night = false;
    this.celebrating = false;
    this.city = 'Tokyo';
    this.skinColor = '#b8896d';
    this.shirtColor = '#50685c';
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
    this.container.replaceChildren(this.renderer.domElement);

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(42, 1, 0.1, 120);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2.05;

    this.ambient = new T.HemisphereLight(0xdceeff, 0x8b8170, 2.1);
    this.sun = new T.DirectionalLight(0xffe6c4, 3);
    this.sun.position.set(-14, 24, 12);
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
      for (const fn of this.actors) fn(t);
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
    this.scene.background = new T.Color(this.night ? 0x172638 : 0xb4ccd3);
    this.ambient.intensity = this.night ? 0.7 : 2.1;
    this.sun.intensity = this.night ? 0.6 : 3;
  }

  rebuild(recenter = false) {
    if (!this.scene) return;
    this.actors = [];
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    this.scene.remove(this.group);
    this.group = new T.Group();
    this.scene.add(this.group);

    if (this.mode === 'world') {
      this.buildCityScene();
      if (recenter) {
        this.camera.position.set(14, 12, 18);
        this.controls.target.set(0, 1.5, 0);
      }
    } else {
      this.buildAvatar();
      if (recenter) {
        this.camera.position.set(3.8, 2.6, 6.2);
        this.controls.target.set(0, 1.5, 0);
      }
    }
    this.controls.update();
  }

  box(parent, x, y, z, w, h, d, color) {
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color, roughness: 0.8 })
    );
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  ell(parent, x, y, z, rx, ry, rz, color) {
    const m = new T.Mesh(
      new T.SphereGeometry(1, 24, 16),
      new T.MeshStandardMaterial({ color, roughness: 0.8 })
    );
    m.position.set(x, y, z);
    m.scale.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  buildCityScene() {
    this.box(this.group, 0, -0.5, 0, 20, 0.5, 16, 0x81977c);
    if (this.city === 'Tokyo') {
      for (let i = 0; i < 5; i++) {
        this.box(this.group, 0, i * 0.8, -1, 2.8 - i * 0.45, 0.68, 2.8 - i * 0.45, 0xe0cdb0);
        this.box(this.group, 0, i * 0.8 + 0.68, -1, 3.3 - i * 0.45, 0.16, 3.3 - i * 0.45, 0x91423c);
      }
    } else if (this.city === 'Londres') {
      this.box(this.group, -2, 0, -2, 1.4, 5.2, 1.4, 0xd4c0a3);
      this.box(this.group, -2, 5.2, -2, 0.9, 0.8, 0.9, 0x706b59);
    } else {
      this.box(this.group, 0, 0, -2, 3.4, 2.4, 2.4, 0xd7c6a9);
      this.ell(this.group, 0, 2.4, -2, 1.1, 0.9, 1.1, 0x85988d);
    }
  }

  buildAvatar() {
    this.ell(this.group, 0, 0, 0, 1.5, 0.08, 1.5, 0x8ea388);
    const body = new T.Group();
    this.group.add(body);
    this.box(body, 0, 0.95, 0, 0.72, 0.85, 0.36, this.shirtColor);
    this.box(body, -0.18, 0.05, 0, 0.25, 0.9, 0.28, 0x3b495e);
    this.box(body, 0.18, 0.05, 0, 0.25, 0.9, 0.28, 0x3b495e);
    this.ell(body, 0, 2.1, 0, 0.26, 0.3, 0.26, this.skinColor);
    const armL = this.box(body, -0.5, 1.05, 0, 0.2, 0.7, 0.22, this.shirtColor);
    const armR = this.box(body, 0.5, 1.05, 0, 0.2, 0.7, 0.22, this.shirtColor);
    this.actors.push((t) => {
      if (this.celebrating) {
        armL.rotation.z = -2.4 + Math.sin(t * 6) * 0.2;
        armR.rotation.z = 2.4 - Math.sin(t * 6) * 0.2;
        body.position.y = Math.abs(Math.sin(t * 5)) * 0.25;
      } else {
        armL.rotation.z = 0.08 * Math.sin(t * 2);
        armR.rotation.z = -0.08 * Math.sin(t * 2);
        body.position.y = 0;
      }
    });
  }

  renderRewardThumb(name) {
    if (this.thumbCache.has(name)) return this.thumbCache.get(name);
    if (!this.renderer) return '';
    this.miniRoot.clear();
    const p = new T.Group();
    const n = name.toLowerCase();
    const col = 0xbc3656;
    this.box(p, 0, 0, 0, 1.4, 0.1, 1.4, 0xd8cfc0);
    if (/daruma/.test(n)) {
      this.ell(p, 0, 0.55, 0, 0.45, 0.52, 0.4, 0xb93632);
      this.ell(p, 0, 0.68, 0.32, 0.3, 0.24, 0.1, 0xf0dfc2);
    } else if (/maneki/.test(n)) {
      this.ell(p, 0, 0.5, 0, 0.38, 0.45, 0.34, 0xf5f2ea);
      this.ell(p, 0, 0.92, 0, 0.3, 0.27, 0.27, 0xf5f2ea);
      this.box(p, 0, 0.45, 0.32, 0.22, 0.28, 0.06, 0xe2b84a);
    } else if (/origami/.test(n)) {
      this.box(p, 0, 0.35, 0, 0.45, 0.35, 0.35, 0xe8dfd0);
      this.box(p, -0.45, 0.5, 0, 0.45, 0.05, 0.35, 0xd66872);
      this.box(p, 0.45, 0.5, 0, 0.45, 0.05, 0.35, 0xd66872);
    } else if (/kimono|sweat|veste|t-shirt/.test(n)) {
      this.box(p, 0, 0.2, 0, 0.68, 0.8, 0.26, col);
      this.box(p, -0.46, 0.55, 0, 0.26, 0.35, 0.22, col);
      this.box(p, 0.46, 0.55, 0, 0.26, 0.35, 0.22, col);
    } else {
      this.box(p, 0, 0.15, 0, 0.58, 0.62, 0.36, 0x456f85);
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

    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(160, 160);
    for (let y = 0; y < 160; y++) {
      const srcRow = (159 - y) * 160 * 4;
      imgData.data.set(pixels.subarray(srcRow, srcRow + 160 * 4), y * 160 * 4);
    }
    ctx.putImageData(imgData, 0, 0);
    const url = canvas.toDataURL('image/png');
    this.thumbCache.set(name, url);
    return url;
  }
}
