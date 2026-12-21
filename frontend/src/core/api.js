const STORAGE_KEY = 'lingua_modular_state_v1';

export function defaultState() {
  return {
    xp: 0,
    activeLang: 'pt',
    profiles: {},
    immersion: {},
    progress: {},
    appearance: {
      skin: '#b8896d',
      shirt: '#50685c',
      hair: '#2c221e',
      equipped: { body: 'T-shirt', legs: 'Pantalon', feet: 'Baskets' },
      celebration: 'Bellingham',
    },
    voices: {},
  };
}

function mergeState(data) {
  const defaults = defaultState();
  if (!data || typeof data !== 'object' || Array.isArray(data)) return defaults;
  return {
    ...defaults,
    ...data,
    appearance: {
      ...defaults.appearance,
      ...(data.appearance || {}),
      equipped: {
        ...defaults.appearance.equipped,
        ...(data.appearance?.equipped || {}),
      },
    },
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

async function postAuth(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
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
  return { status: res.status, body };
}

export async function loginUser(username, password) {
  const { body } = await postAuth('/api/auth/login', { username, password });
  return body;
}

export async function registerUser(username, password, inviteCode = '') {
  const payload = { username, password };
  if (inviteCode && inviteCode.trim()) {
    payload.invite_code = inviteCode.trim();
  }
  const { status, body } = await postAuth('/api/auth/register', payload);
  if (status === 202 || body.status === 'pending') {
    return { pending: true, message: body.message || 'Compte en attente de validation.' };
  }
  return body;
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    throw new Error(body?.error || `Erreur serveur (${res.status})`);
  }
  return body;
}

export function adminListUsers() {
  return apiRequest('/api/admin/users');
}

export function adminSetUserStatus(id, status) {
  return apiRequest(`/api/admin/users/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  });
}

export function adminSetUserRole(id, role) {
  return apiRequest(`/api/admin/users/${encodeURIComponent(id)}/role`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
}

export function adminDeleteUser(id) {
  return apiRequest(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function adminListInvites() {
  return apiRequest('/api/admin/invites');
}

export function adminCreateInvite(expiresInDays = 7, role = 'user') {
  return apiRequest('/api/admin/invites', {
    method: 'POST',
    body: JSON.stringify({ expires_in_days: Number(expiresInDays) || 7, role }),
  });
}

export function adminDeleteInvite(code) {
  return apiRequest(`/api/admin/invites/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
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

export async function changePassword(currentPassword, newPassword) {
  const { body } = await postAuth('/api/auth/change-password', {
    current_password: currentPassword,
    new_password: newPassword,
  });
  return body;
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
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return mergeState(JSON.parse(raw));
  } catch {
    return defaultState();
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
    return data && typeof data === 'object' ? mergeState(data) : null;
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
