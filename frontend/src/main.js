import {
  defaultState,
  getAuthStatus,
  loginUser,
  registerUser,
  logoutUser,
  loadManifest,
  loadLanguagePack,
  loadRewardsMeta,
  loadLocalState,
  saveLocalState,
  clearLocalState,
  fetchServerProgress,
  syncProgressServer,
  resolveConceptArtUrl,
} from './core/api.js';
import { CourseJourney } from './course/journey.js';
import { World3DViewer } from './world3d/viewer.js';

const $ = (id) => document.getElementById(id);

let state = defaultState();
let auth = { mode: 'static', authenticated: false, user: null };
let authMode = 'login'; // 'login' | 'register'
const packCache = new Map();
let manifest = [];
let rewardsMeta = null;
let journey = null;
let viewer = null;

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function updateTheme(page) {
  const active = manifest.find((m) => m.code === state.activeLang);
  document.body.style.setProperty('--theme', page === 'home' ? '#7351e7' : active?.themeColor || '#7351e7');
}

function updateAuthUI() {
  const locked = auth.mode === 'server' && !auth.authenticated;
  $('authGate').classList.toggle('hidden', !locked);
  document.querySelector('.nav').classList.toggle('hidden', locked);
  if (locked) {
    $('homeView').classList.add('hidden');
    $('courseView').classList.add('hidden');
    $('characterView').classList.add('hidden');
  }
  $('userBadge').classList.toggle('hidden', !auth.authenticated);
  $('userBadge').textContent = auth.authenticated ? `👤 ${auth.user.username}` : '';
  $('logoutBtn').classList.toggle('hidden', !auth.authenticated);
  $('authOpenBtn').classList.toggle('hidden', auth.authenticated || auth.mode === 'server');
  $('accountBtn').classList.toggle('hidden', locked);
}

function setAuthTab(mode) {
  authMode = mode;
  $('tabLoginBtn').classList.toggle('primary', mode === 'login');
  $('tabRegisterBtn').classList.toggle('primary', mode === 'register');
  $('authSubmitBtn').textContent = mode === 'login' ? 'Se connecter' : 'Créer un compte';
  $('authPassword').setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
  $('authError').classList.add('hidden');
  if (auth.mode === 'static') {
    $('authNotice').textContent = 'Aperçu statique : démarre le serveur Rust / Docker pour activer l’authentification réelle.';
    $('authNotice').classList.remove('hidden');
  } else {
    $('authNotice').classList.add('hidden');
  }
}

function navigate(page) {
  if (auth.mode === 'server' && !auth.authenticated) {
    updateAuthUI();
    return;
  }
  document.body.dataset.page = page;
  document.querySelectorAll('.nav button').forEach((b) => {
    b.classList.toggle('active', b.dataset.page === page);
  });
  $('homeView').classList.toggle('hidden', page !== 'home');
  $('courseView').classList.toggle('hidden', page !== 'course');
  $('characterView').classList.toggle('hidden', page !== 'character');
  updateTheme(page);
  if (page === 'character') {
    viewer.init();
    renderCollection();
  }
}

function persistState() {
  if (auth.mode === 'server') {
    if (auth.authenticated) syncProgressServer(state, true);
  } else {
    saveLocalState(state);
  }
}

async function selectLanguage(code) {
  state.activeLang = code;
  persistState();
  let pack = packCache.get(code);
  if (!pack) {
    try {
      pack = await loadLanguagePack(code, auth.mode === 'server');
      packCache.set(code, pack);
    } catch (err) {
      showToast(err.message);
      if (auth.mode === 'server') {
        auth = await getAuthStatus();
        updateAuthUI();
      }
      return;
    }
  }
  viewer.city = pack.city || 'Tokyo';
  journey.setPack(pack);
  navigate('course');
  journey.render();
}

function renderHomeGrid() {
  const grid = $('languagesGrid');
  grid.replaceChildren();
  for (const item of manifest) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-card';
    btn.disabled = !item.enabled;
    const flagEl = document.createElement('span');
    flagEl.className = 'flag';
    flagEl.textContent = item.flag;
    const titleEl = document.createElement('strong');
    titleEl.textContent = item.name;
    const subEl = document.createElement('small');
    subEl.textContent = item.enabled ? item.country : 'Coming soon';
    btn.append(flagEl, titleEl, subEl);
    if (item.enabled) {
      btn.onclick = () => selectLanguage(item.code);
    }
    grid.append(btn);
  }
}

function earnedRewardsSet() {
  const earned = new Set(rewardsMeta.starterCosmetics || []);
  for (const item of manifest.filter((m) => m.enabled)) {
    const lp = state.progress[item.code];
    if (!lp) continue;
    const pack = packCache.get(item.code);
    if (!pack) continue;
    const common = rewardsMeta.commonSchedule || [];
    const local = pack.rewards?.local || [];
    for (const [idStr, ok] of Object.entries(lp.passed || {})) {
      if (!ok) continue;
      const id = Number(idStr);
      if (id === 1) common.slice(0, 2).forEach((x) => earned.add(x));
      else if (id <= 17 && common[id]) earned.add(common[id]);
      if (id >= 2 && id <= local.length + 1) earned.add(local[id - 2]);
      if (id >= 101) {
        const sec = pack.secrets?.find((s) => s.id === id);
        if (sec?.reward) earned.add(sec.reward);
      }
    }
  }
  return earned;
}

async function renderCollection() {
  for (const item of manifest.filter((m) => m.enabled && !packCache.has(m.code))) {
    try {
      packCache.set(item.code, await loadLanguagePack(item.code, auth.mode === 'server'));
    } catch {
      // Skip if unauthenticated
    }
  }
  const filterSelect = $('collectFilterLang');
  if (filterSelect.options.length === 1) {
    for (const item of manifest.filter((m) => m.enabled)) {
      filterSelect.add(new Option(item.name, item.code));
    }
  }

  const allItems = [];
  for (const name of rewardsMeta.starterCosmetics || []) {
    allItems.push({ lang: 'Commun', code: 'common', name });
  }
  for (const name of rewardsMeta.commonSchedule || []) {
    allItems.push({ lang: 'Commun', code: 'common', name });
  }
  for (const item of manifest.filter((m) => m.enabled)) {
    const pack = packCache.get(item.code);
    const uniqueNames = [...new Set([...(pack?.rewards?.local || []), ...(pack?.rewards?.secrets || [])])];
    for (const name of uniqueNames) {
      allItems.push({ lang: item.name, code: item.code, name });
    }
  }

  const earned = earnedRewardsSet();
  const filterCode = filterSelect.value;
  const query = $('collectSearch').value.trim().toLowerCase();
  const filtered = allItems.filter(
    (entry) =>
      (filterCode === 'all' || entry.code === filterCode) &&
      (!query || `${entry.name} ${entry.lang}`.toLowerCase().includes(query))
  );

  $('collectCount').textContent = `${filtered.length} / ${allItems.length} entrées`;
  const grid = $('collectionGrid');
  grid.replaceChildren();
  for (const entry of filtered) {
    const unlocked = earned.has(entry.name);
    const card = document.createElement('article');
    card.className = `collect-card${unlocked ? '' : ' locked'}`;
    const thumb = viewer.renderRewardThumb(entry.name);
    if (thumb) {
      const img = document.createElement('img');
      img.src = thumb;
      img.alt = entry.name;
      card.append(img);
    }
    const meta = document.createElement('small');
    meta.textContent = `${entry.lang} · ${unlocked ? 'Débloqué' : 'À débloquer'}`;
    const title = document.createElement('strong');
    title.textContent = entry.name;
    const desc = document.createElement('small');
    desc.textContent = rewardsMeta.descriptions?.[entry.name] || 'Récompense de progression.';
    card.append(meta, title, desc);
    grid.append(card);
  }
}

function applyLoadedState() {
  $('xpBadge').textContent = `✦ ${state.xp || 0} XP`;
  viewer.skinColor = state.appearance.skin;
  viewer.shirtColor = state.appearance.shirt;
  $('skinColor').value = state.appearance.skin;
  $('shirtColor').value = state.appearance.shirt;
  journey.state = state;
}

async function onAuthenticated(user) {
  auth = { mode: 'server', authenticated: true, user };
  clearLocalState();
  const serverState = await fetchServerProgress();
  state = serverState || defaultState();
  applyLoadedState();
  updateAuthUI();
  renderHomeGrid();
  navigate('home');
  showToast(`Connecté en tant que ${user.username}`);
}

async function boot() {
  try {
    [auth, manifest, rewardsMeta] = await Promise.all([
      getAuthStatus(),
      loadManifest(),
      loadRewardsMeta(),
    ]);
  } catch (err) {
    showToast(err.message);
    return;
  }

  if (auth.mode === 'server') {
    clearLocalState();
    if (auth.authenticated) {
      const serverState = await fetchServerProgress();
      state = serverState || defaultState();
    }
  } else {
    state = loadLocalState();
  }

  viewer = new World3DViewer($('viewport3d'));
  journey = new CourseJourney({
    courseHost: $('courseHost'),
    onboardHost: $('onboardHost'),
    state,
    rewardsMeta,
    onProgressChange: () => {
      $('xpBadge').textContent = `✦ ${state.xp || 0} XP`;
      persistState();
    },
    onToast: showToast,
  });
  applyLoadedState();

  $('tabLoginBtn').onclick = () => setAuthTab('login');
  $('tabRegisterBtn').onclick = () => setAuthTab('register');
  $('authForm').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = $('authError');
    errEl.classList.add('hidden');
    if (auth.mode === 'static') {
      errEl.textContent = 'Connexion impossible en mode fichier statique : lance le serveur Rust (docker compose up).';
      errEl.classList.remove('hidden');
      return;
    }
    const username = $('authUsername').value.trim();
    const password = $('authPassword').value;
    $('authSubmitBtn').disabled = true;
    try {
      const user = authMode === 'login'
        ? await loginUser(username, password)
        : await registerUser(username, password);
      $('authPassword').value = '';
      await onAuthenticated(user);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      $('authSubmitBtn').disabled = false;
    }
  };

  $('authOpenBtn').onclick = () => {
    setAuthTab('login');
    $('authGate').classList.toggle('hidden');
  };

  $('logoutBtn').onclick = async () => {
    await logoutUser();
    auth = { mode: 'server', authenticated: false, user: null };
    clearLocalState();
    state = defaultState();
    packCache.clear();
    applyLoadedState();
    setAuthTab('login');
    updateAuthUI();
    showToast('Déconnecté.');
  };

  document.querySelectorAll('.nav button').forEach((btn) => {
    btn.onclick = async () => {
      if (btn.dataset.page === 'course' && !journey.pack) {
        await selectLanguage(state.activeLang || 'pt');
        return;
      }
      navigate(btn.dataset.page);
    };
  });

  $('modeWorldBtn').onclick = () => {
    viewer.mode = 'world';
    $('modeWorldBtn').classList.add('active');
    $('modeAvatarBtn').classList.remove('active');
    $('sceneTitle').textContent = viewer.city;
    viewer.rebuild(true);
  };
  $('modeAvatarBtn').onclick = () => {
    viewer.mode = 'avatar';
    $('modeAvatarBtn').classList.add('active');
    $('modeWorldBtn').classList.remove('active');
    $('sceneTitle').textContent = 'Mon explorateur';
    viewer.rebuild(true);
  };
  $('nightBtn').onclick = () => {
    viewer.night = !viewer.night;
    viewer.applyLighting();
  };
  $('celebrateBtn').onclick = () => {
    viewer.celebrating = !viewer.celebrating;
    $('celebrateBtn').classList.toggle('active', viewer.celebrating);
  };
  $('skinColor').oninput = (e) => {
    state.appearance.skin = e.target.value;
    viewer.skinColor = e.target.value;
    viewer.rebuild();
    persistState();
  };
  $('shirtColor').oninput = (e) => {
    state.appearance.shirt = e.target.value;
    viewer.shirtColor = e.target.value;
    viewer.rebuild();
    persistState();
  };
  $('conceptArtBtn').onclick = () => {
    $('artImage').src = resolveConceptArtUrl();
    $('artDialog').showModal();
  };
  $('closeArtBtn').onclick = () => $('artDialog').close();
  $('collectFilterLang').onchange = renderCollection;
  $('collectSearch').oninput = renderCollection;

  $('accountBtn').onclick = () => {
    const [backdrop, sheet] = journey.createModal();
    const h2 = document.createElement('h2');
    h2.textContent = auth.authenticated ? `Compte · ${auth.user.username}` : 'Mon compte (mode local)';
    const info = document.createElement('p');
    info.textContent = `XP total : ${state.xp || 0} · Langue active : ${state.activeLang}`;
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Réinitialiser la progression';
    reset.onclick = () => {
      if (confirm('Effacer toute la progression ?')) {
        state = defaultState();
        clearLocalState();
        persistState();
        location.reload();
      }
    };
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'primary';
    close.textContent = 'Fermer';
    close.onclick = () => backdrop.remove();
    const row = document.createElement('div');
    row.className = 'controls';
    row.append(reset, close);
    sheet.append(h2, info, row);
  };

  setAuthTab('login');
  renderHomeGrid();
  updateAuthUI();
  if (!(auth.mode === 'server' && !auth.authenticated)) {
    navigate('home');
  }
}

boot();
