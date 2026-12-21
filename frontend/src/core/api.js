const STORAGE_KEY = 'lingua_modular_state_v1';

export function defaultState() {
  return {
    xp: 0,
    activeLang: 'pt',
    profiles: {},
    immersion: {},
    progress: {},
    appearance: { skin: '#b8896d', shirt: '#50685c' },
    voices: {},
  };
}

async function fetchJsonWithFallback(urls) {
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: 'same-origin' });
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

export async function getAuthStatus() {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('json')) {
      return { mode: 'server', authenticated: true, user: await res.json() };
    }
    if (res.status === 401 && ct.includes('json')) {
      return { mode: 'server', authenticated: false, user: null };
    }
  } catch {
    // Fallback to static mode
  }
  return { mode: 'static', authenticated: false, user: null };
}

async function postAuth(url, username, password) {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  let body = {};
  try {
    body = await res.json();
  } catch {
    body = {};
  }
  if (!res.ok) {
    throw new Error(body.error || `Erreur serveur (${res.status})`);
  }
  return body;
}

export function loginUser(username, password) {
  return postAuth('/api/auth/login', username, password);
}

export function registerUser(username, password) {
  return postAuth('/api/auth/register', username, password);
}

export async function logoutUser() {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
  } catch {
    // Ignore in static mode
  }
}

export async function loadManifest() {
  return fetchJsonWithFallback([
    '/api/languages',
    '/data/languages/index.json',
    '../data/languages/index.json',
  ]);
}

export async function loadLanguagePack(code, serverMode = false) {
  if (serverMode) {
    const res = await fetch(`/api/languages/${encodeURIComponent(code)}`, {
      credentials: 'same-origin',
    });
    if (res.status === 401) throw new Error('Authentification requise.');
    if (!res.ok) throw new Error(`Impossible de charger le pack ${code}.`);
    return res.json();
  }
  return fetchJsonWithFallback([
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
  const defaults = defaultState();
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

export function clearLocalState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchServerProgress() {
  try {
    const res = await fetch('/api/progress', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? { ...defaultState(), ...data } : null;
  } catch {
    return null;
  }
}

export async function syncProgressServer(state, serverAuthenticated = false) {
  if (!serverAuthenticated) return;
  try {
    await fetch('/api/progress', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
  } catch {
    // Ignore transient network errors
  }
}
