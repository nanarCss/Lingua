import * as T from '../../vendor/three/three.module.js';

/**
 * Per-country 3D island region anchors, camera targets, and styling aligned with the Lingua concept art.
 */
export const EXPLORER_WORLDS = {
  pt: {
    title: 'Brésil',
    subtitle: 'Descobre o Brasil em português.',
    oceanColor: 0x167891,
    shallowColor: 0x29b6c8,
    skyColor: 0x8cc0d8,
    nightSky: 0x0f1b2d,
    totalModules: 72,
    regions: [
      { id: 'sudeste', name: 'Sudeste · Rio', icon: '🏛', color: '#f59e0b', unlockAt: 0, total: 10, pos: [6.8, 2.5, 4.2], cam: [14, 8.5, 13] },
      { id: 'nordeste', name: 'Nordeste', icon: '🌴', color: '#eab308', unlockAt: 10, total: 12, pos: [7.2, 2.0, -5.8], cam: [15, 8.0, -11] },
      { id: 'centro', name: 'Centro-Oeste', icon: '⛰', color: '#f97316', unlockAt: 22, total: 14, pos: [-0.5, 3.2, -0.5], cam: [5.5, 9.5, 8.5] },
      { id: 'norte', name: 'Norte · Amazônia', icon: '🌿', color: '#10b981', unlockAt: 36, total: 18, pos: [-6.8, 2.1, -5.2], cam: [-13, 8.5, -12] },
      { id: 'sul', name: 'Sul · Iguaçu', icon: '❄', color: '#38bdf8', unlockAt: 54, total: 18, pos: [-4.5, 2.2, 6.8], cam: [-11, 8.5, 14] },
    ],
  },
  ja: {
    title: 'Japon',
    subtitle: 'Découvre le Japon en rouge et blanc.',
    oceanColor: 0xdbe1e8,
    shallowColor: 0xf1f5f9,
    skyColor: 0xf8fafc,
    nightSky: 0x111827,
    totalModules: 80,
    regions: [
      { id: 'tokyo', name: 'Tokyo · Modernité', icon: '🗼', color: '#cc0000', unlockAt: 0, total: 12, pos: [6.2, 2.6, 3.5], cam: [13.5, 8.0, 11.5] },
      { id: 'kyoto', name: 'Kyoto · Sanctuaires', icon: '⛩', color: '#cc0000', unlockAt: 12, total: 14, pos: [-5.8, 2.3, 4.0], cam: [-12.5, 7.5, 12] },
      { id: 'fuji', name: 'Mont Fuji', icon: '🗻', color: '#cc0000', unlockAt: 26, total: 16, pos: [0.0, 5.2, -4.8], cam: [5.5, 10.5, 8.5] },
      { id: 'nikko', name: 'Pont rouge · Nikkō', icon: '🌉', color: '#cc0000', unlockAt: 42, total: 18, pos: [-6.2, 2.2, -3.5], cam: [-13, 8.0, -9.5] },
      { id: 'shodo', name: 'Atelier · かな・漢字', icon: '✍', color: '#cc0000', unlockAt: 60, total: 20, pos: [4.8, 2.3, -4.2], cam: [11, 8.0, -10] },
    ],
  },
  es: {
    title: 'Espagne',
    subtitle: 'Explora España de Madrid a Andalucía.',
    oceanColor: 0x1f6e8c,
    shallowColor: 0x3ba1bd,
    skyColor: 0xebd8b7,
    nightSky: 0x171a2b,
    totalModules: 64,
    regions: [
      { id: 'madrid', name: 'Madrid · Plaza Mayor', icon: '🏛', color: '#aa151b', unlockAt: 0, total: 10, pos: [0.5, 2.8, 0.5], cam: [8, 9, 10] },
      { id: 'sevilla', name: 'Séville · Giralda', icon: '🌞', color: '#f1bf00', unlockAt: 10, total: 22, pos: [-5.5, 2.5, 4.5], cam: [-12, 8.5, 11.5] },
      { id: 'granada', name: 'Grenade · Alhambra', icon: '⛰', color: '#aa151b', unlockAt: 32, total: 32, pos: [5.8, 3.0, -3.8], cam: [13, 9, -9.5] },
    ],
  },
  en: {
    title: 'Royaume-Uni',
    subtitle: 'Discover the Thames and Westminster.',
    oceanColor: 0x1b4275,
    shallowColor: 0x386aa3,
    skyColor: 0xc2d4e8,
    nightSky: 0x0d1729,
    totalModules: 80,
    regions: [
      { id: 'westminster', name: 'Westminster · Big Ben', icon: '🕰', color: '#012169', unlockAt: 0, total: 26, pos: [-4.5, 3.0, 2.5], cam: [-11.5, 8.5, 11] },
      { id: 'city', name: 'Tower Bridge · Tamise', icon: '🌉', color: '#c8102e', unlockAt: 26, total: 26, pos: [5.5, 2.6, 1.5], cam: [12.5, 8, 10.5] },
      { id: 'parks', name: 'Hyde Park & Palace', icon: '🌳', color: '#012169', unlockAt: 52, total: 28, pos: [0, 2.7, -4.5], cam: [6, 9, -11] },
    ],
  },
  fr: {
    title: 'France',
    subtitle: 'Découvre Paris le long de la Seine.',
    oceanColor: 0x1e5599,
    shallowColor: 0x4682c4,
    skyColor: 0xcadbf0,
    nightSky: 0x0e182b,
    totalModules: 60,
    regions: [
      { id: 'eiffel', name: 'Champ-de-Mars', icon: '🗼', color: '#0055a4', unlockAt: 0, total: 20, pos: [-4.2, 3.4, 2.2], cam: [-11, 8.5, 11] },
      { id: 'seine', name: 'Île de la Cité', icon: '🌉', color: '#ef4135', unlockAt: 20, total: 40, pos: [4.5, 2.5, -1.5], cam: [11, 8, -9] },
    ],
  },
  it: {
    title: 'Italie',
    subtitle: 'Esplora Roma e la Toscana.',
    oceanColor: 0x1d7a70,
    shallowColor: 0x3ca396,
    skyColor: 0xe6dec8,
    nightSky: 0x121d24,
    totalModules: 60,
    regions: [
      { id: 'roma', name: 'Roma · Colosseo', icon: '🏛', color: '#cd212a', unlockAt: 0, total: 30, pos: [4.2, 2.6, 2.8], cam: [11.5, 8.5, 11] },
      { id: 'toscana', name: 'Toscana · Cipressi', icon: '🌿', color: '#008c45', unlockAt: 30, total: 30, pos: [-4.8, 2.9, -2.5], cam: [-11.5, 8.5, -9] },
    ],
  },
};

function makeMat(color, roughness = 0.78, opts = {}) {
  return new T.MeshStandardMaterial({ color, roughness, ...opts });
}

function addMesh(group, geo, color, x, y, z, roughness = 0.78, opts = {}) {
  const m = new T.Mesh(geo, makeMat(color, roughness, opts));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

function addPalm(group, x, y, z, height = 1.6, frondColor = 0x2f7d44) {
  const g = new T.Group();
  g.position.set(x, y, z);
  addMesh(g, new T.CylinderGeometry(0.05, 0.09, height, 8), 0x7c5a3f, 0, height / 2, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leaf = addMesh(g, new T.BoxGeometry(0.58, 0.04, 0.14), frondColor, Math.cos(a) * 0.25, height, Math.sin(a) * 0.25);
    leaf.rotation.y = -a;
    leaf.rotation.z = -0.25;
  }
  group.add(g);
}

function addTree(group, x, y, z, color = 0x2d6b3c, scale = 1) {
  const g = new T.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  addMesh(g, new T.CylinderGeometry(0.06, 0.09, 0.65, 7), 0x5c4330, 0, 0.32, 0);
  addMesh(g, new T.DodecahedronGeometry(0.42, 0), color, 0, 0.85, 0);
  addMesh(g, new T.DodecahedronGeometry(0.3, 0), color, 0.22, 0.72, 0.15);
  group.add(g);
}

function addCloudRing(group, actors, skyHex = 0xffffff) {
  for (let i = 0; i < 7; i++) {
    const cg = new T.Group();
    const angle = (i / 7) * Math.PI * 2;
    const dist = 14 + (i % 3) * 2.5;
    const y = 6.2 + (i % 2) * 1.4;
    for (let k = 0; k < 3; k++) {
      const puff = addMesh(
        cg,
        new T.SphereGeometry(0.75 + (k === 1 ? 0.3 : 0), 12, 10),
        skyHex,
        (k - 1) * 0.7,
        k === 1 ? 0.25 : 0,
        0,
        0.95,
        { transparent: true, opacity: 0.78 }
      );
      puff.scale.set(1.2, 0.68, 0.9);
      puff.castShadow = false;
    }
    group.add(cg);
    actors.push((t) => {
      const a = angle + t * 0.035;
      cg.position.set(Math.cos(a) * dist, y + Math.sin(t * 0.5 + i) * 0.18, Math.sin(a) * dist);
      cg.rotation.y = -a;
    });
  }
}

function addOceanAndShore(group, actors, world) {
  const sea = addMesh(group, new T.CylinderGeometry(42, 42, 0.4, 64), world.oceanColor, 0, -0.45, 0, 0.35);
  sea.castShadow = false;

  // Inner shallow lagoon glow ring
  const lagoon = addMesh(group, new T.CylinderGeometry(14.5, 15.2, 0.15, 56), world.shallowColor, 0, -0.18, 0, 0.3);
  lagoon.castShadow = false;

  // Coastal foam ring
  const foam = addMesh(group, new T.TorusGeometry(11.3, 0.14, 10, 64), 0xffffff, 0, -0.05, 0, 0.5, {
    transparent: true,
    opacity: 0.55,
  });
  foam.rotation.x = Math.PI / 2;
  foam.castShadow = false;
  actors.push((t) => {
    const s = 1 + Math.sin(t * 1.4) * 0.014;
    foam.scale.set(s, s, 1);
  });
}

function addWaterfall(group, actors, x, topY, z, streamColor = 0x7ae2f2) {
  addMesh(group, new T.BoxGeometry(1.1, topY, 0.18), streamColor, x, topY / 2, z, 0.25, {
    transparent: true,
    opacity: 0.86,
  });
  addMesh(group, new T.CylinderGeometry(1.3, 1.4, 0.08, 24), streamColor, x, 0.06, z + 0.8, 0.2);
  for (let i = 0; i < 6; i++) {
    const drop = addMesh(group, new T.SphereGeometry(0.14, 8, 8), 0xffffff, x + (i - 2.5) * 0.2, 0.2, z + 0.18, 0.4);
    actors.push((t) => {
      const phase = ((t * 1.4 + i * 0.17) % 1);
      drop.position.y = topY * (1 - phase);
      drop.scale.setScalar(0.6 + Math.sin(phase * Math.PI) * 0.7);
    });
  }
}

function addSailboat(group, actors, radius, speed, phase, color = 0xffffff) {
  const b = new T.Group();
  addMesh(b, new T.BoxGeometry(0.32, 0.14, 0.72), 0x8a5a36, 0, 0.07, 0);
  addMesh(b, new T.ConeGeometry(0.28, 0.72, 4), color, 0, 0.52, 0).rotation.y = Math.PI / 4;
  group.add(b);
  actors.push((t) => {
    const a = t * speed + phase;
    b.position.set(Math.cos(a) * radius, 0.02 + Math.sin(t * 2 + phase) * 0.04, Math.sin(a) * radius);
    b.rotation.y = -a;
  });
}

function buildBrazilIsland(group, actors, done) {
  const world = EXPLORER_WORLDS.pt;
  addOceanAndShore(group, actors, world);
  addCloudRing(group, actors, 0xffffff);

  // Island cliffs & lush emerald plateaus
  addMesh(group, new T.CylinderGeometry(10.8, 11.4, 0.9, 48), 0x7a6855, 0, 0.35, 0, 0.9);
  addMesh(group, new T.CylinderGeometry(10.5, 10.8, 0.35, 48), 0x3b7a42, 0, 0.85, 0, 0.82);

  // Central plateau ridge + animated waterfall (Centro-Oeste)
  addMesh(group, new T.CylinderGeometry(2.6, 3.3, 1.8, 24), 0x6f5e4d, -0.5, 1.7, -0.6, 0.9);
  addMesh(group, new T.CylinderGeometry(2.5, 2.7, 0.3, 24), 0x4b8a44, -0.5, 2.65, -0.6, 0.8);
  addWaterfall(group, actors, -0.5, 2.6, 1.9);

  // Winding Amazon river lobe (Norte)
  addMesh(group, new T.CylinderGeometry(4.2, 4.6, 0.45, 28), 0x266b3a, -5.6, 1.0, -4.2, 0.85);
  addMesh(group, new T.TorusGeometry(2.8, 0.32, 8, 28, Math.PI * 1.1), 0x2bb0c5, -6.2, 1.18, -4.0, 0.25).rotation.x = Math.PI / 2;
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7;
    addTree(group, -6.2 + Math.cos(a) * 2.5, 1.2, -4.5 + Math.sin(a) * 2.2, 0x1e562e, 1.1);
  }

  // Nordeste golden sand dunes & palms
  addMesh(group, new T.SphereGeometry(2.6, 20, 14), 0xebd186, 7.2, 0.85, -5.5, 0.9).scale.set(1.3, 0.45, 1.1);
  addMesh(group, new T.SphereGeometry(1.8, 18, 12), 0xe4c26d, 5.4, 0.85, -6.8, 0.9).scale.set(1.2, 0.55, 0.9);
  addPalm(group, 6.2, 1.05, -4.2, 1.7);
  addPalm(group, 8.2, 1.05, -4.8, 1.45);
  // Lighthouse in Nordeste
  if (done >= 4) {
    addMesh(group, new T.CylinderGeometry(0.18, 0.28, 1.4, 12), 0xffffff, 8.6, 1.7, -3.8);
    addMesh(group, new T.ConeGeometry(0.28, 0.3, 12), 0xcc0000, 8.6, 2.55, -3.8);
  }

  // Sudeste: Rio beaches, Sugarloaf mountain, Corcovado + Cristo Redentor, Skyline
  addMesh(group, new T.CylinderGeometry(3.5, 4.1, 0.3, 24), 0xf0dc9c, 6.8, 0.92, 4.0, 0.85);
  // Sugarloaf rock
  addMesh(group, new T.ConeGeometry(1.35, 2.8, 16), 0x62735f, 8.4, 2.2, 4.6, 0.85);
  // Corcovado + Cristo Redentor
  addMesh(group, new T.ConeGeometry(1.2, 2.5, 16), 0x4b7447, 5.8, 2.1, 6.0, 0.85);
  addMesh(group, new T.CylinderGeometry(0.14, 0.18, 0.95, 10), 0xfaf7ef, 5.8, 3.65, 6.0);
  addMesh(group, new T.BoxGeometry(0.95, 0.13, 0.14), 0xfaf7ef, 5.8, 3.92, 6.0);
  // City towers & churches (grow as modules pass!)
  const cityCount = Math.min(8, 3 + Math.floor(done / 2));
  for (let i = 0; i < cityCount; i++) {
    const h = 0.7 + (i % 3) * 0.45;
    addMesh(group, new T.BoxGeometry(0.55, h, 0.55), i % 2 ? 0xf5eedc : 0xdbe2e8, 4.5 + (i % 4) * 0.72, 1.05 + h / 2, 2.4 + Math.floor(i / 4) * 0.8);
  }

  // Sul: Jacaranda purple blossoms + Cathedral spires
  for (let i = 0; i < 6; i++) {
    addTree(group, -5.6 + (i % 3) * 1.15, 1.05, 5.8 + Math.floor(i / 3) * 1.2, 0x8b5cf6, 1.05);
  }
  addMesh(group, new T.BoxGeometry(1.3, 0.9, 0.9), 0xf3e7cf, -4.0, 1.5, 6.8);
  addMesh(group, new T.ConeGeometry(0.32, 0.9, 8), 0xa84b3e, -4.4, 2.35, 6.8);
  addMesh(group, new T.ConeGeometry(0.32, 0.9, 8), 0xa84b3e, -3.6, 2.35, 6.8);

  // Living ocean sailboats
  addSailboat(group, actors, 12.6, 0.18, 0.4, 0xffffff);
  addSailboat(group, actors, 13.4, -0.14, 2.8, 0xfef08a);
}

function buildJapanIsland(group, actors, done) {
  const world = EXPLORER_WORLDS.ja;
  addOceanAndShore(group, actors, world);
  addCloudRing(group, actors, 0xffffff);

  // Crimson Hinomaru sun orb behind Fuji (strictly pure red #cc0000!)
  const sun = addMesh(group, new T.SphereGeometry(3.4, 32, 24), 0xcc0000, 0, 5.6, -13.5, 0.3);
  sun.castShadow = false;

  // Snowy white island terrain (pure white & silver-grey winter cliff)
  addMesh(group, new T.CylinderGeometry(10.6, 11.2, 0.85, 48), 0xd1d5db, 0, 0.35, 0, 0.9);
  addMesh(group, new T.CylinderGeometry(10.3, 10.6, 0.35, 48), 0xffffff, 0, 0.85, 0, 0.85);

  // Sculpted Mount Fuji with white snow peak
  addMesh(group, new T.ConeGeometry(3.8, 4.4, 32), 0xe5e7eb, 0, 3.0, -4.8, 0.88);
  addMesh(group, new T.ConeGeometry(1.75, 2.05, 32), 0xffffff, 0, 4.25, -4.8, 0.82);

  // Kyoto: Crimson 5-story pagoda + Torii gate on bay
  for (let i = 0; i < 5; i++) {
    const w = 1.65 - i * 0.24;
    addMesh(group, new T.BoxGeometry(w, 0.44, w), 0xffffff, -5.8, 1.2 + i * 0.56, 4.0);
    addMesh(group, new T.BoxGeometry(w + 0.36, 0.13, w + 0.36), 0xcc0000, -5.8, 1.48 + i * 0.56, 4.0);
  }
  addMesh(group, new T.CylinderGeometry(0.04, 0.06, 0.7, 8), 0xcc0000, -5.8, 4.25, 4.0);

  // Floating vermilion Torii in southern lagoon
  for (const s of [-0.75, 0.75]) {
    addMesh(group, new T.BoxGeometry(0.18, 1.8, 0.18), 0xcc0000, -1.8 + s, 0.9, 9.5);
  }
  addMesh(group, new T.BoxGeometry(1.9, 0.16, 0.18), 0xcc0000, -1.8, 1.45, 9.5);
  addMesh(group, new T.BoxGeometry(2.3, 0.18, 0.22), 0xcc0000, -1.8, 1.85, 9.5);

  // Tokyo skyline + crimson Tokyo Tower
  const towerCount = Math.min(7, 3 + Math.floor(done / 4));
  for (let i = 0; i < towerCount; i++) {
    const h = 0.85 + (i % 3) * 0.55;
    addMesh(group, new T.BoxGeometry(0.6, h, 0.6), 0xffffff, 4.8 + (i % 3) * 0.85, 1.02 + h / 2, 2.2 + Math.floor(i / 3) * 0.95);
  }
  addMesh(group, new T.ConeGeometry(0.45, 2.8, 4), 0xcc0000, 6.4, 2.4, 3.8).rotation.y = Math.PI / 4;

  // Nikkō crimson arched bridge over silver river
  addMesh(group, new T.BoxGeometry(2.2, 0.16, 0.52), 0xcc0000, -6.2, 1.35, -3.5);
  addMesh(group, new T.CylinderGeometry(1.5, 1.5, 0.08, 24), 0xe2e8f0, -6.2, 1.04, -3.5);

  // Snowy white winter plum & pine trees (NO pink!)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    addTree(group, Math.cos(a) * 7.8, 1.02, Math.sin(a) * 7.0, 0xffffff, 0.95);
  }

  addSailboat(group, actors, 12.8, 0.15, 0.8, 0xffffff);
  addSailboat(group, actors, 13.6, -0.12, 3.6, 0xcc0000);
}

function buildGenericCountryIsland(group, actors, code, done) {
  const world = EXPLORER_WORLDS[code] || EXPLORER_WORLDS.es;
  addOceanAndShore(group, actors, world);
  addCloudRing(group, actors, 0xffffff);

  const ground = code === 'es' ? 0xd9b86c : code === 'it' ? 0x628c4e : 0x5c8a5e;
  const cliff = code === 'es' ? 0x9e6346 : 0x736c60;
  addMesh(group, new T.CylinderGeometry(10.2, 10.8, 0.85, 48), cliff, 0, 0.35, 0, 0.9);
  addMesh(group, new T.CylinderGeometry(9.9, 10.2, 0.35, 48), ground, 0, 0.85, 0, 0.85);

  // River ribbon
  addMesh(group, new T.BoxGeometry(20, 0.08, 1.6), world.shallowColor, 0, 1.01, 1.2, 0.2);

  if (code === 'en') {
    // Big Ben + bridge + red bus
    addMesh(group, new T.BoxGeometry(1.0, 3.4, 1.0), 0xe6d6b8, -4.5, 2.7, 2.5);
    addMesh(group, new T.ConeGeometry(0.75, 1.1, 4), 0x1e293b, -4.5, 4.95, 2.5).rotation.y = Math.PI / 4;
    addMesh(group, new T.BoxGeometry(2.8, 0.25, 0.7), 0xd4c8b4, 5.5, 1.35, 1.2);
    addMesh(group, new T.BoxGeometry(0.6, 1.4, 0.6), 0x012169, 4.4, 1.7, 1.2);
    addMesh(group, new T.BoxGeometry(0.6, 1.4, 0.6), 0x012169, 6.6, 1.7, 1.2);
    addMesh(group, new T.BoxGeometry(0.65, 0.45, 0.3), 0xc8102e, 5.5, 1.7, 1.2);
  } else if (code === 'fr') {
    // Eiffel Tower + Haussmann blocks
    addMesh(group, new T.ConeGeometry(1.1, 4.2, 4), 0x64748b, -4.2, 3.1, 2.2).rotation.y = Math.PI / 4;
    for (let i = 0; i < 4; i++) {
      addMesh(group, new T.BoxGeometry(0.9, 1.1, 0.9), 0xf8f5ee, 3.2 + i * 1.1, 1.55, -1.5);
      addMesh(group, new T.BoxGeometry(0.96, 0.22, 0.96), 0x0055a4, 3.2 + i * 1.1, 2.2, -1.5);
    }
  } else if (code === 'it') {
    // Colosseum ring + Tuscan cypresses
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      addMesh(group, new T.BoxGeometry(0.45, 1.1, 0.45), 0xf3e8d2, 4.2 + Math.cos(a) * 1.4, 1.55, 2.8 + Math.sin(a) * 1.1);
    }
    for (let i = 0; i < 6; i++) {
      addMesh(group, new T.ConeGeometry(0.32, 1.8, 8), 0x008c45, -5.8 + i * 0.75, 1.9, -2.5 + (i % 2) * 1.1);
    }
  } else {
    // Spain: Golden plaza + red Giralda tower + Alhambra domes
    addMesh(group, new T.BoxGeometry(2.6, 0.9, 2.2), 0xf4e3b8, 0.5, 1.45, 0.5);
    addMesh(group, new T.BoxGeometry(0.95, 3.0, 0.95), 0xaa151b, -5.5, 2.5, 4.5);
    addMesh(group, new T.ConeGeometry(0.65, 0.8, 4), 0xf1bf00, -5.5, 4.4, 4.5).rotation.y = Math.PI / 4;
    addMesh(group, new T.BoxGeometry(2.2, 1.1, 1.6), 0xecd9aa, 5.8, 1.55, -3.8);
  }

  const extras = Math.min(6, Math.floor(done / 4));
  for (let i = 0; i < extras + 3; i++) {
    const a = i * 1.1;
    addTree(group, Math.cos(a) * 7.2, 1.02, Math.sin(a) * 6.5, code === 'es' ? 0x5c8038 : 0x3b7a42, 1);
  }
  addSailboat(group, actors, 12.2, 0.16, 1.1, 0xffffff);
}

/**
 * Populate a Three.js Group with the procedural diorama for `code`.
 */
export function buildCountryDiorama(group, actors, code, completedCount) {
  if (code === 'pt') buildBrazilIsland(group, actors, completedCount);
  else if (code === 'ja') buildJapanIsland(group, actors, completedCount);
  else buildGenericCountryIsland(group, actors, code, completedCount);
}
