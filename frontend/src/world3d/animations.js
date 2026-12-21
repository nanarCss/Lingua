/**
 * Skeletal animation catalog and world exploration metadata aligned with W8amin/Lingua (V0.66).
 */
export const ANIMATION_CATALOG = [
  ['Repos', 'human', 2],
  ['Marche', 'human', 1.2],
  ['Course', 'human', 0.7],
  ['Bellingham', 'human', 3.8],
  ['Samba', 'human', 1.1],
  ['Capoeira (ginga)', 'human', 1.8],
  ['Football (tir)', 'human', 1.4],
  ['Salutation', 'human', 1.6],
  ['Saut de joie', 'human', 1.3],
  ['Vol d’oiseau', 'bird', 0.65],
  ['Marche du jaguar', 'jaguar', 1.2],
  ['Marche du capybara', 'capybara', 1.6],
  ['Mbappé — bras croisés', 'human', 3],
  ['Cristiano Ronaldo — SIUUUU', 'human', 3.2],
  ['Neymar — danse', 'human', 2.4],
  ['Ronaldinho — shaka', 'human', 2.6],
  ['Alok — DJ', 'human', 2.4],
  ['Anitta — danse', 'human', 2.4],
  ['Jongles football', 'human', 2],
  ['Pandeiro', 'human', 1.6],
  ['Frevo', 'human', 2],
  ['Surf', 'human', 2.8],
  ['Boire un café', 'human', 3],
  ['Caresser un capybara', 'human', 3],
  ['Carnaval', 'human', 2.4],
];

export const rad = (deg) => (deg * Math.PI) / 180;

/**
 * Compute joint Euler angles (degrees) for animation `i` at time `t`.
 */
export function animationAngles(i, t) {
  const a = {};
  const dur = ANIMATION_CATALOG[i]?.[2] || 2;
  const kind = ANIMATION_CATALOG[i]?.[1] || 'human';
  const p = (t / dur) * Math.PI * 2;
  const w = Math.sin(p);
  const c = Math.cos(p);
  const set = (n, x = 0, y = 0, z = 0) => {
    a[n] = [x, y, z];
  };

  if (kind === 'human') {
    set('Buste', i === 3 ? -23 : i === 2 ? 12 : i === 5 ? 8 : 2 * w);
    set('Bassin', 0, i === 4 ? 15 * w : 0, i === 4 ? 8 * w : 0);
    set('Cou', i === 3 ? 8 : 0, i === 4 ? 12 * w : 0);
    for (const [s, k] of [['G', -1], ['D', 1]]) {
      set(
        'Épaule ' + s,
        i === 1 ? 30 * w * k : i === 2 ? 55 * w * k : i === 4 ? 35 * w * k : i === 5 ? 25 * w * k : 0,
        0,
        i === 3 ? k * 124 : i === 7 && k === 1 ? 145 : i === 8 ? k * 100 : k * 8
      );
      set('Coude ' + s, i === 3 ? 0 : i === 2 ? -85 : i === 7 && k === 1 ? -55 : -12);
      set('Poignet ' + s, 0, i === 7 && k === 1 ? 25 * w : 0);
      set(
        'Hanche ' + s,
        i === 1 ? 32 * w * k : i === 2 ? 55 * w * k : i === 6 && k === 1 ? 65 * w : i === 5 ? 25 * w * k : i === 8 ? 20 : 0
      );
      set('Genou ' + s, i === 1 ? Math.max(0, 45 * w * k) : i === 2 ? Math.max(0, 80 * w * k) : i === 8 ? 35 : 5);
      set('Cheville ' + s, i === 1 ? 12 * w * k : i === 2 ? 20 * w * k : 0);
    }

    const f = ((t / dur) % 1 + 1) % 1;
    const ease = (x) => {
      const clamped = Math.max(0, Math.min(1, x));
      return clamped * clamped * (3 - 2 * clamped);
    };
    const env = ease(f / 0.22) * ease((1 - f) / 0.22);
    const q = Math.sin(p * 2);

    if (i === 12) {
      set('Buste', -5 * env, 8 * w);
      for (const [s, k] of [['G', -1], ['D', 1]]) {
        set('Épaule ' + s, -65 * env, 0, k * (8 + 24 * env));
        set('Coude ' + s, -110 * env);
        set('Poignet ' + s, 0, k * 45 * env, k * 15 * env);
      }
    }
    if (i === 13) {
      set('Racine', 0, 360 * ease(f / 0.65));
      set('Buste', -12 * env);
      for (const [s, k] of [['G', -1], ['D', 1]]) {
        set(
          'Épaule ' + s,
          -25 * env,
          0,
          k * (8 + 140 * Math.sin(Math.PI * Math.min(1, f / 0.65)) + 35 * ease((f - 0.65) / 0.15) * ease((1 - f) / 0.15))
        );
        set('Genou ' + s, 45 * Math.abs(w));
        set('Hanche ' + s, -20 * Math.abs(w));
      }
    }
    if (i === 14 || i === 17 || i === 24) {
      set('Bassin', 0, 20 * w, 12 * q);
      set('Buste', 5 * q, 15 * w, 10 * w);
      for (const [s, k] of [['G', -1], ['D', 1]]) {
        set('Épaule ' + s, 35 * w * k, 15 * q, k * (45 + 25 * q));
        set('Coude ' + s, -55 - 20 * w * k);
        set('Hanche ' + s, 20 * w * k, 0, 8 * k);
        set('Genou ' + s, 15 + 25 * Math.max(0, w * k));
      }
    }
    if (i === 15) {
      set('Épaule D', -40 * env, 0, 80 * env);
      set('Coude D', -75 * env);
      set('Poignet D', 0, 35 * w, 20 * w);
      set('Buste', 0, 12 * w);
    }
    if (i === 16 || i === 19) {
      set('Buste', 8 + 5 * w, 10 * w);
      set('Épaule G', -45, 0, -25);
      set('Coude G', -75);
      set('Épaule D', -55 + 20 * q, 0, 25);
      set('Coude D', -70 + 25 * q);
      set('Poignet D', 20 * q, 0, 15 * q);
    }
    if (i === 18) {
      for (const [s, k] of [['G', -1], ['D', 1]]) {
        set('Hanche ' + s, -45 * Math.max(0, w * k));
        set('Genou ' + s, 35 * Math.max(0, c * k));
        set('Cheville ' + s, -20 * Math.max(0, w * k));
        set('Épaule ' + s, 15 * w * k, 0, k * 30);
      }
    }
    if (i === 20) {
      set('Buste', 8 * w, 0, 12 * q);
      for (const [s, k] of [['G', -1], ['D', 1]]) {
        set('Épaule ' + s, -20 * w * k, 0, k * (85 + 35 * q));
        set('Coude ' + s, -35);
        set('Hanche ' + s, -55 * Math.max(0, w * k));
        set('Genou ' + s, 55 * Math.max(0, c * k));
      }
    }
    if (i === 21) {
      set('Buste', 15, 15 * w, 12 * w);
      set('Bassin', 0, 25, 8 * w);
      for (const [s, k] of [['G', -1], ['D', 1]]) {
        set('Épaule ' + s, 20 * w * k, 0, k * (65 + 15 * q));
        set('Hanche ' + s, -25, 0, k * 15);
        set('Genou ' + s, 45 + 12 * w * k);
        set('Cheville ' + s, -15);
      }
    }
    if (i === 22) {
      set('Épaule D', -35 * env, 0, 12);
      set('Coude D', -125 * env);
      set('Poignet D', -15 * env);
      set('Cou', 12 * env);
    }
    if (i === 23) {
      set('Buste', 40 * env);
      set('Hanche G', -30 * env);
      set('Hanche D', -30 * env);
      set('Genou G', 45 * env);
      set('Genou D', 45 * env);
      set('Épaule D', -35 * env, 0, 15);
      set('Coude D', -25 + 20 * q * env);
      set('Poignet D', 15 * q * env);
    }
    if (i === 3) {
      const run = f < 0.28;
      const u = (f - 0.28) / 0.72;
      const e = ease(u / 0.22);
      const stride = Math.sin(f * 30 * Math.PI);
      if (run) {
        set('Buste', 12);
        for (const [s, k] of [['G', -1], ['D', 1]]) {
          set('Épaule ' + s, 50 * stride * k, 0, k * 10);
          set('Coude ' + s, -80);
          set('Hanche ' + s, 45 * stride * k);
          set('Genou ' + s, Math.max(0, 65 * stride * k));
        }
      } else {
        set('Buste', -23 * e);
        for (const [s, k] of [['G', -1], ['D', 1]]) {
          set('Épaule ' + s, 0, 0, k * (8 + 116 * e));
          set('Coude ' + s, -12 * (1 - e));
          set('Hanche ' + s, 0);
          set('Genou ' + s, 5);
        }
      }
    }
  }
  return a;
}

export const WORLD_DESTINATIONS = {
  pt: {
    city: 'Brésil',
    label: '🇧🇷 Brésil · Atlas en 5 régions',
    stages: [
      ['A1', 10, 'sudeste', 'Rio de Janeiro & Sudeste'],
      ['A2', 22, 'nordeste', 'Salvador & littoral du Nordeste'],
      ['B1', 36, 'centro', 'Brasília & Pantanal'],
      ['B2', 54, 'norte', 'Amazonie & Manaus'],
      ['C1', 72, 'sul', 'Curitiba & chutes d’Iguaçu'],
    ],
    regions: {
      norte: { x: -7.5, z: -7.5, name: 'Norte · Amazonie', info: 'Manaus, Théâtre Amazonas & fleuve Amazone' },
      nordeste: { x: 8.5, z: -7.5, name: 'Nordeste', info: 'Salvador, Pelourinho, Olinda & dunes du Maranhão' },
      centro: { x: -4.5, z: 0, name: 'Centro-Oeste', info: 'Brasília, Cathédrale de Niemeyer & Pantanal' },
      sudeste: { x: 8, z: 4.5, name: 'Sudeste', info: 'Rio de Janeiro, Copacabana, Pain de Sucre & Ouro Preto' },
      sul: { x: 0, z: 9.5, name: 'Sul', info: 'Curitiba, Florianópolis & chutes d’Iguaçu' },
    },
    landmarks: {
      sudeste: [
        [1, 'Copacabana', 'beach', 1.8, 1.2],
        [3, 'Pain de Sucre', 'mountain', 2.4, -1.5],
        [5, 'MASP · São Paulo', 'masp', -1.8, -1.3],
        [7, 'Église d’Ouro Preto', 'church', -1.8, 1.5],
        [10, 'Stade du Maracanã', 'stadium', -0.3, 2.2],
      ],
      nordeste: [
        [1, 'Pelourinho', 'houses', -1.4, -1.2],
        [4, 'Phare de Barra', 'lighthouse', 1.8, 1.4],
        [8, 'Olinda', 'church', -1.4, 1.4],
        [12, 'Lençóis Maranhenses', 'dunes', 1.6, -1.4],
      ],
      centro: [
        [1, 'Cathédrale de Brasília', 'cathedral', -1.5, -1.2],
        [6, 'Palácio da Alvorada', 'palace', 1.6, -1.2],
        [12, 'Pantanal', 'wetland', 0, 1.6],
      ],
      norte: [
        [1, 'Fleuve Amazone', 'wetland', -1.2, 1.2],
        [6, 'Théâtre Amazonas', 'theatre', 1.5, -1.1],
        [14, 'Forêt de Jaú', 'grove', -1.5, -1.3],
      ],
      sul: [
        [1, 'Jardin botanique de Curitiba', 'grove', -1.4, -1.1],
        [6, 'Pont Hercílio Luz', 'bridge', 1.6, 1.1],
        [14, 'Chutes d’Iguaçu', 'falls', 0, 1.8],
      ],
    },
  },
  es: {
    city: 'Madrid',
    label: '🇪🇸 Espagne · Madrid & Andalousie',
    landmarks: [
      [1, 'Plaza Mayor', 'houses'],
      [6, 'Parque del Retiro', 'grove'],
      [14, 'Tour de la Giralda', 'lighthouse'],
      [28, 'Pont romain de Cordoue', 'bridge'],
      [48, 'Alhambra & Jardins', 'palace'],
    ],
  },
  en: {
    city: 'Londres',
    label: '🇬🇧 Royaume-Uni · Londres & Tamise',
    landmarks: [
      [1, 'Big Ben · Westminster', 'tower'],
      [6, 'Tower Bridge', 'bridge'],
      [14, 'Hyde Park', 'grove'],
      [30, 'Palais de Buckingham', 'palace'],
      [50, 'Stade de Wembley', 'stadium'],
    ],
  },
  fr: {
    city: 'Paris',
    label: '🇫🇷 France · Paris & Île-de-France',
    landmarks: [
      [1, 'Tour Eiffel', 'tower'],
      [6, 'Pont Alexandre III', 'bridge'],
      [14, 'Jardin du Luxembourg', 'grove'],
    ],
  },
  it: {
    city: 'Rome',
    label: '🇮🇹 Italie · Rome & Toscane',
    landmarks: [
      [1, 'Colisée', 'stadium'],
      [6, 'Piazza & Fontaine', 'palace'],
      [14, 'Cyprès de Toscane', 'grove'],
    ],
  },
  ja: {
    city: 'Tokyo',
    label: '🇯🇵 Japon · Tokyo, Kyoto & Mont Fuji',
    landmarks: [
      [1, 'Sanctuaire & Torii vermillon', 'torii'],
      [6, 'Pagode à 5 étages', 'pagoda'],
      [14, 'Mont Fuji enneigé', 'fuji'],
      [28, 'Pont rouge de Nikkō', 'bridge_red'],
      [50, 'Pavillon & Jardin zen', 'zen'],
    ],
  },
};

export function equipSlotForName(name) {
  const n = (name || '').toLowerCase();
  if (/casquette|béret|chapeau/.test(n)) return 'head';
  if (/lunettes/.test(n)) return 'eyes';
  if (/sac à dos|sac de voyage/.test(n)) return 'back';
  if (/montre/.test(n)) return 'wrist';
  if (/baskets/.test(n)) return 'feet';
  if (/short|pantalon/.test(n)) return 'legs';
  if (/t-shirt|sweat|veste|tenue|maillot|kimono|marinière/.test(n)) return 'body';
  return null;
}

export function findAnimationIndex(name) {
  const n = (name || '').toLowerCase();
  if (!n) return 0;
  if (n.includes('saut')) return ANIMATION_CATALOG.findIndex((a) => a[0].toLowerCase().includes('saut'));
  if (n.includes('surf')) return ANIMATION_CATALOG.findIndex((a) => a[0].toLowerCase() === 'surf');
  const exact = ANIMATION_CATALOG.findIndex((a) => a[0].toLowerCase() === n);
  if (exact >= 0) return exact;
  const partial = ANIMATION_CATALOG.findIndex((a) => a[0].toLowerCase().includes(n) || n.includes(a[0].toLowerCase().split(' ')[0]));
  return partial >= 0 ? partial : 0;
}
