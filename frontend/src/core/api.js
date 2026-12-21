const STORAGE_KEY = 'lingua_modular_state_v1';

async function fetchJsonWithFallback(urls) {
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('json') || url.endsWith('.json')) {
          return await res.json();
        }
      }
    } catch {
      // Try next fallback URL
    }
  }
  throw new Error('Impossible de charger les données depuis : ' + urls.join(', '));
}

export async function loadManifest() {
  return fetchJsonWithFallback([
    '/api/languages',
    '/data/languages/index.json',
    '../data/languages/index.json',
  ]);
}

export async function loadLanguagePack(code) {
  return fetchJsonWithFallback([
    `/api/languages/${encodeURIComponent(code)}`,
    `/data/languages/${encodeURIComponent(code)}.json`,
    `../data/languages/${encodeURIComponent(code)}.json`,
  ]);
}

export async function loadRewardsMeta() {
  return fetchJsonWithFallback([
    '/api/rewards',
    '/data/rewards.json',
    '../data/rewards.json',
  ]);
}

export function resolveConceptArtUrl() {
  return './assets/concept-art.png';
}

export function loadLocalState() {
  const defaults = {
    xp: 0,
    activeLang: 'pt',
    profiles: {},
    immersion: {},
    progress: {},
    appearance: { skin: '#b8896d', shirt: '#50685c' },
    voices: {},
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export async function syncProgressServer(state) {
  try {
    await fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
  } catch {
    // Static mode fallback: localStorage remains source of truth
  }
}
