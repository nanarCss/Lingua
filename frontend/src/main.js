import {
  defaultState,
  getAuthStatus,
  loginUser,
  registerUser,
  logoutUser,
  changePassword,
  adminListUsers,
  adminSetUserStatus,
  adminSetUserRole,
  adminDeleteUser,
  adminListInvites,
  adminCreateInvite,
  adminDeleteInvite,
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
import {
  ANIMATION_CATALOG,
  WORLD_DESTINATIONS,
  equipSlotForName,
  findAnimationIndex,
} from './world3d/animations.js';
import { EXPLORER_WORLDS } from './world3d/diorama.js';
import { getWritingSummary } from './course/writing.js';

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

const THEME_KEY = 'lingua_color_theme';

function getPreferredTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function buildThemeIcon(isDark) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (isDark) {
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '4');
    svg.append(circle);
    for (const [x1, y1, x2, y2] of [
      [12, 2, 12, 4], [12, 20, 12, 22], [4.93, 4.93, 6.34, 6.34],
      [17.66, 17.66, 19.07, 19.07], [2, 12, 4, 12], [20, 12, 22, 12],
      [6.34, 17.66, 4.93, 19.07], [19.07, 4.93, 17.66, 6.34],
    ]) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(x1));
      line.setAttribute('y1', String(y1));
      line.setAttribute('x2', String(x2));
      line.setAttribute('y2', String(y2));
      svg.append(line);
    }
  } else {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z');
    svg.append(path);
  }
  return svg;
}

function applyColorTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage errors
  }
  const btn = $('themeToggleBtn');
  if (btn) {
    const isDark = next === 'dark';
    btn.replaceChildren(buildThemeIcon(isDark));
    const label = isDark ? 'Passer en thème clair' : 'Passer en thème sombre';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', String(isDark));
  }
  if (viewer) {
    viewer.night = next === 'dark';
    viewer.applyLighting();
  }
}

function updateTheme(page) {
  const active = manifest.find((m) => m.code === state.activeLang);
  if (active?.code) {
    document.body.dataset.lang = active.code;
  } else {
    delete document.body.dataset.lang;
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (page === 'home' || page === 'admin' || !active?.themeColor) {
    document.body.style.removeProperty('--theme');
    if (metaTheme) metaTheme.setAttribute('content', '#7351e7');
  } else {
    document.body.style.setProperty('--theme', active.themeColor);
    if (metaTheme) metaTheme.setAttribute('content', active.themeColor);
  }
}

function updateSidebarSummary() {
  const ctx = $('sidebarContext');
  const box = $('sidebarLangSummary');
  if (!ctx || !box) return;
  if (!journey?.pack || !journey.pack.enabled) {
    ctx.classList.add('hidden');
    box.replaceChildren();
    return;
  }
  const pack = journey.pack;
  const done = journey.completedChain();
  const total = pack.modules.length;
  ctx.classList.remove('hidden');
  box.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = `${pack.flag} ${pack.name}`;
  const stat = document.createElement('span');
  stat.className = 'muted';
  stat.textContent = `${done} / ${total} modules`;
  box.append(title, stat);
}

function updateAuthUI() {
  const locked = auth.mode === 'server' && !auth.authenticated;
  $('authGate').classList.toggle('hidden', !locked);
  $('sidebarNav').classList.toggle('hidden', locked);
  if (locked) {
    $('homeView').classList.add('hidden');
    $('courseView').classList.add('hidden');
    $('explorerView').classList.add('hidden');
    $('characterView').classList.add('hidden');
    $('progressView').classList.add('hidden');
    $('adminView').classList.add('hidden');
    $('sidebarContext').classList.add('hidden');
    $('sidebarRegions').classList.add('hidden');
    $('adminUsersList').replaceChildren();
    $('adminInvitesList').replaceChildren();
  }
  $('userBadge').classList.toggle('hidden', !auth.authenticated);
  $('userBadge').textContent = auth.authenticated
    ? `👤 ${auth.user.username}${auth.user.role === 'admin' ? ' (admin)' : ''}`
    : '';
  $('logoutBtn').classList.toggle('hidden', !auth.authenticated);
  $('authOpenBtn').classList.toggle('hidden', auth.authenticated || auth.mode === 'server');
  $('accountBtn').classList.toggle('hidden', locked);
  $('navAdminBtn').classList.toggle('hidden', !(auth.authenticated && auth.user?.role === 'admin'));
}

function setAuthTab(mode) {
  authMode = mode;
  $('tabLoginBtn').classList.toggle('primary', mode === 'login');
  $('tabRegisterBtn').classList.toggle('primary', mode === 'register');
  $('authSubmitBtn').textContent = mode === 'login' ? 'Se connecter' : 'Créer un compte';
  $('authPassword').setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
  $('inviteField').classList.toggle('hidden', mode !== 'register');
  $('authError').classList.add('hidden');
  $('authSuccess').classList.add('hidden');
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
  if (page === 'admin' && auth.user?.role !== 'admin') {
    page = 'home';
  }
  document.body.dataset.page = page;
  document.querySelectorAll('.nav button').forEach((b) => {
    b.classList.toggle('active', b.dataset.page === page);
  });
  $('homeView').classList.toggle('hidden', page !== 'home');
  $('courseView').classList.toggle('hidden', page !== 'course');
  $('explorerView').classList.toggle('hidden', page !== 'explorer');
  $('characterView').classList.toggle('hidden', page !== 'character');
  $('progressView').classList.toggle('hidden', page !== 'progress');
  $('adminView').classList.toggle('hidden', page !== 'admin');
  $('sidebarRegions').classList.toggle('hidden', page !== 'explorer');
  updateTheme(page);
  if (page === 'explorer') {
    viewer.mode = 'world';
    syncWorldExplorer();
    renderExplorerHUD();
    viewer.mountTo($('explorerViewport'));
    viewer.rebuild(true);
  } else if (page === 'character') {
    viewer.mode = 'avatar';
    $('modeAvatarBtn')?.classList.add('active');
    $('modeWorldBtn')?.classList.remove('active');
    syncWorldExplorer();
    viewer.mountTo($('viewport3d'));
    viewer.rebuild(true);
    renderCharacterTabs();
  } else if (page === 'progress') {
    renderProgressDashboard();
  } else if (page === 'admin') {
    renderAdminPanel();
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
  const destInfo = WORLD_DESTINATIONS[code];
  viewer.langCode = code;
  viewer.city = destInfo?.city || pack.city || 'Tokyo';
  viewer.completedCount = countCompletedModules(code);
  journey.setPack(pack);
  updateSidebarSummary();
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
    btn.dataset.lang = item.code;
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

let characterTab = 'cos';
const explorerPinNodes = new Map();

function countCompletedModules(code) {
  const passed = state.progress?.[code]?.passed || {};
  let n = 0;
  while (passed[String(n + 1)]) n++;
  return n;
}

function renderExplorerHUD() {
  const code = state.activeLang && EXPLORER_WORLDS[state.activeLang] ? state.activeLang : 'pt';
  const world = EXPLORER_WORLDS[code] || EXPLORER_WORLDS.pt;
  const done = countCompletedModules(code);
  const packItem = manifest.find((m) => m.code === code);
  const total = packItem?.counts?.reduce((a, b) => a + b, 0) || world.totalModules || 72;
  const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));

  const expLangSel = $('expLangSelect');
  if (expLangSel) {
    if (expLangSel.options.length === 0) {
      for (const item of manifest) {
        if (EXPLORER_WORLDS[item.code]) {
          expLangSel.add(new Option(`${item.flag} ${item.fullName}`, item.code));
        }
      }
    }
    expLangSel.value = code;
  }

  if ($('expCountryTitle')) $('expCountryTitle').textContent = world.title;
  if ($('expCountrySub')) $('expCountrySub').textContent = world.subtitle;
  if ($('expCountryPct')) $('expCountryPct').textContent = `${pct} %`;
  if ($('expCountryBar')) $('expCountryBar').style.width = `${pct}%`;

  const activeRegion = world.regions.find((r) => r.id === viewer.region);
  if ($('expZoneBadge')) $('expZoneBadge').textContent = activeRegion ? activeRegion.name : 'Vue globale';
  if ($('expNightBtn')) {
    $('expNightBtn').textContent = viewer.night ? '🌙' : '☀';
    $('expNightBtn').classList.toggle('active', !viewer.night);
  }

  if ($('expContinueSub')) {
    const nextMod = Math.min(total, done + 1);
    const regionLabel = activeRegion ? activeRegion.name : world.regions[0]?.name || world.title;
    $('expContinueSub').textContent = packItem?.enabled
      ? `${regionLabel} · Module ${nextMod}`
      : `${world.title} · Pack bientôt disponible`;
  }
  if ($('expContinueBtn')) $('expContinueBtn').disabled = !packItem?.enabled;

  // Sidebar regions list (concept-art bottom-left card)
  if ($('sidebarRegionsTitle')) {
    $('sidebarRegionsTitle').textContent = code === 'pt' ? 'RÉGIONS DU BRÉSIL' : `EXPLORER · ${world.title.toUpperCase()}`;
  }
  const sList = $('sidebarRegionsList');
  if (sList) {
    sList.replaceChildren();
    for (const rg of world.regions) {
      const localDone = Math.max(0, Math.min(rg.total, done - rg.unlockAt));
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `region-row${viewer.region === rg.id ? ' active' : ''}`;
      const ico = document.createElement('span');
      ico.className = 'region-ico';
      ico.textContent = rg.icon;
      const nameEl = document.createElement('span');
      nameEl.className = 'region-name';
      nameEl.textContent = rg.name;
      const countEl = document.createElement('small');
      countEl.textContent = `${localDone}/${rg.total}`;
      row.append(ico, nameEl, countEl);
      row.onclick = () => focusExplorerRegion(rg);
      sList.append(row);
    }
  }

  // Projected 3D pin nodes
  const pinHost = $('explorerPins');
  if (pinHost) {
    pinHost.replaceChildren();
    explorerPinNodes.clear();
    for (const rg of world.regions) {
      const localDone = Math.max(0, Math.min(rg.total, done - rg.unlockAt));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `explorer-pin hidden${viewer.region === rg.id ? ' active' : ''}`;
      const badge = document.createElement('span');
      badge.className = 'pin-dot';
      badge.textContent = rg.icon;
      const copy = document.createElement('span');
      copy.className = 'pin-copy';
      const title = document.createElement('strong');
      title.textContent = rg.name;
      const sub = document.createElement('small');
      sub.textContent = `${localDone} / ${rg.total} modules`;
      copy.append(title, sub);
      btn.append(badge, copy);
      btn.onclick = () => focusExplorerRegion(rg);
      pinHost.append(btn);
      explorerPinNodes.set(rg.id, btn);
    }
  }
}

function focusExplorerRegion(rg) {
  viewer.region = rg ? rg.id : 'all';
  viewer.mode = 'world';
  if (rg) {
    viewer.flyTo(rg.cam, [rg.pos[0], 1.2, rg.pos[2]]);
  } else {
    viewer.recenter();
  }
  renderExplorerHUD();
}

async function renderProgressDashboard() {
  const grid = $('progressStatsGrid');
  if (!grid) return;
  grid.replaceChildren();
  for (const item of manifest.filter((m) => m.enabled)) {
    if (!packCache.has(item.code)) {
      try {
        packCache.set(item.code, await loadLanguagePack(item.code, auth.mode === 'server'));
      } catch {
        // Ignore if unauthenticated
      }
    }
    const pack = packCache.get(item.code);
    const total = item.counts?.reduce((a, b) => a + b, 0) || pack?.modules?.length || 0;
    const done = countCompletedModules(item.code);
    const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));

    const card = document.createElement('article');
    card.className = 'collect-card';
    const meta = document.createElement('small');
    meta.textContent = `${item.flag} ${item.country}`;
    const title = document.createElement('strong');
    title.textContent = `${item.fullName} · ${pct} %`;
    const bar = document.createElement('progress');
    bar.max = Math.max(1, total);
    bar.value = done;
    const desc = document.createElement('small');
    desc.textContent = `${done} / ${total} modules validés`;
    card.append(meta, title, bar, desc);

    if (pack?.writingLessons?.length) {
      const lp = (state.progress[item.code] ??= { passed: {}, records: {} });
      const wSum = getWritingSummary(pack, lp);
      const wNote = document.createElement('small');
      wNote.textContent = `✍ Écriture : ${wSum.doneLessons}/${wSum.totalLessons} leçons · ${wSum.practicedChars}/${wSum.totalChars} tracés`;
      card.append(wNote);
    }

    const goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.textContent = 'Explorer en 3D';
    goBtn.onclick = () => {
      state.activeLang = item.code;
      persistState();
      navigate('explorer');
    };
    card.append(goBtn);
    grid.append(card);
  }
}

function isAnimationName(name) {
  const low = (name || '').toLowerCase();
  if ((rewardsMeta?.starterAnimations || []).some((x) => x.toLowerCase() === low)) return true;
  if (low.includes('animation') || low.includes('saut joie')) return true;
  return ANIMATION_CATALOG.some((a) => a[0].toLowerCase() === low);
}

function syncWorldExplorer() {
  const destSelect = $('worldDestSelect');
  if (destSelect && destSelect.options.length === 0) {
    for (const [code, info] of Object.entries(WORLD_DESTINATIONS)) {
      destSelect.add(new Option(info.label, code));
    }
  }
  const code = state.activeLang && WORLD_DESTINATIONS[state.activeLang] ? state.activeLang : 'pt';
  if (destSelect) destSelect.value = code;
  const dest = WORLD_DESTINATIONS[code] || WORLD_DESTINATIONS.pt;
  const done = countCompletedModules(code);
  const packItem = manifest.find((m) => m.code === code);
  const total = packItem?.counts?.reduce((a, b) => a + b, 0) || (code === 'pt' ? 72 : code === 'es' ? 64 : 80);

  viewer.langCode = code;
  viewer.city = dest.city;
  viewer.completedCount = done;
  viewer.region = $('worldRegionSelect')?.value || 'all';

  $('sceneTitle').textContent = viewer.mode === 'world' ? dest.city : 'Mon explorateur';
  const regionWrap = $('worldRegionWrap');
  if (regionWrap) regionWrap.classList.toggle('hidden', code !== 'pt');

  const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
  if ($('worldBuildLabel')) {
    $('worldBuildLabel').textContent = `Construction du monde (${dest.city}) · ${pct} % (${done} / ${total} modules validés)`;
  }
  if ($('worldBuildProgress')) $('worldBuildProgress').value = pct;

  const disc = $('worldDiscoveries');
  if (disc) {
    disc.replaceChildren();
    const list =
      code === 'pt' && dest.landmarks
        ? (viewer.region === 'all' ? Object.values(dest.landmarks).flat() : dest.landmarks[viewer.region] || [])
        : dest.landmarks || [];
    list.forEach(([at, name], idx) => {
      const unlocked = idx === 0 || done >= at;
      const pill = document.createElement('span');
      pill.className = `discovery-pill${unlocked ? '' : ' locked'}`;
      pill.textContent = unlocked ? `✓ ${name}` : `🔒 ${name}`;
      disc.append(pill);
    });
  }
}

function renderCharacterTabs() {
  $('tabCosmeticsBtn')?.classList.toggle('primary', characterTab === 'cos');
  $('tabAnimationsBtn')?.classList.toggle('primary', characterTab === 'ani');
  $('cosmeticsPane')?.classList.toggle('hidden', characterTab !== 'cos');
  $('animationsPane')?.classList.toggle('hidden', characterTab !== 'ani');
  if (characterTab === 'cos') renderCollection();
  else renderAnimationsTab();
}

function renderAnimationsTab() {
  const earned = earnedRewardsSet();
  const grid = $('animationsGrid');
  if (!grid) return;
  grid.replaceChildren();

  const celeb = state.appearance?.celebration || 'Bellingham';
  if ($('animStatus')) {
    $('animStatus').textContent = `Célébration équipée : ${celeb} · Choisis une animation débloquée pour la jouer sur ton personnage.`;
  }

  const starters = new Set((rewardsMeta?.starterAnimations || []).map((x) => x.toLowerCase()));
  const seen = new Set();
  const candidates = [...(rewardsMeta?.starterAnimations || [])];
  for (const name of rewardsMeta?.commonSchedule || []) {
    if (isAnimationName(name)) candidates.push(name);
  }
  for (const [animName, kind] of ANIMATION_CATALOG) {
    if (kind === 'human' && !candidates.some((c) => c.toLowerCase() === animName.toLowerCase())) {
      candidates.push(animName);
    }
  }

  for (const name of candidates) {
    const low = name.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    const unlocked = starters.has(low) || earned.has(name);
    const idx = findAnimationIndex(name);
    const card = document.createElement('article');
    card.className = `collect-card${unlocked ? '' : ' locked'}${celeb.toLowerCase() === low ? ' equipped' : ''}`;
    const meta = document.createElement('small');
    meta.textContent = unlocked ? (starters.has(low) ? 'De base' : 'Débloquée') : 'À débloquer';
    const title = document.createElement('strong');
    title.textContent = name;
    card.append(meta, title);

    if (unlocked) {
      const actions = document.createElement('div');
      actions.className = 'controls';
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.textContent = '▶ Jouer';
      playBtn.onclick = () => {
        viewer.mode = 'avatar';
        viewer.celebrating = false;
        viewer.animIndex = idx;
        $('modeAvatarBtn')?.classList.add('active');
        $('modeWorldBtn')?.classList.remove('active');
        $('celebrateBtn')?.classList.remove('active');
        $('sceneTitle').textContent = 'Mon explorateur';
        viewer.rebuild(true);
        showToast(`Animation : ${name}`);
      };
      const setBtn = document.createElement('button');
      setBtn.type = 'button';
      setBtn.className = celeb.toLowerCase() === low ? 'primary' : '';
      setBtn.textContent = celeb.toLowerCase() === low ? '★ Célébration' : 'Célébration';
      setBtn.onclick = () => {
        state.appearance.celebration = name;
        viewer.celebrationIndex = idx;
        persistState();
        renderAnimationsTab();
        showToast(`Célébration définie : ${name}`);
      };
      actions.append(playBtn, setBtn);
      card.append(actions);
    }
    grid.append(card);
  }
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
  if (filterSelect.options.length <= 2) {
    for (const item of manifest.filter((m) => m.enabled)) {
      if (![...filterSelect.options].some((o) => o.value === item.code)) {
        filterSelect.add(new Option(item.name, item.code));
      }
    }
  }

  const eq = (state.appearance.equipped ??= { body: 'T-shirt', legs: 'Pantalon', feet: 'Baskets' });
  if ($('equippedSummary')) {
    const activeItems = Object.values(eq).filter(Boolean);
    $('equippedSummary').textContent = activeItems.length
      ? `Tenue équipée : ${activeItems.join(' · ')}`
      : 'Aucun cosmétique équipé.';
  }

  const allItems = [];
  for (const name of rewardsMeta.starterCosmetics || []) {
    allItems.push({ lang: 'Commun', code: 'common', name });
  }
  for (const name of rewardsMeta.commonSchedule || []) {
    if (!isAnimationName(name)) allItems.push({ lang: 'Commun', code: 'common', name });
  }
  for (const item of manifest.filter((m) => m.enabled)) {
    const pack = packCache.get(item.code);
    const uniqueNames = [...new Set([...(pack?.rewards?.local || []), ...(pack?.rewards?.secrets || [])])];
    for (const name of uniqueNames) {
      if (!isAnimationName(name)) allItems.push({ lang: item.name, code: item.code, name });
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

  $('collectCount').textContent = `${filtered.length} / ${allItems.length} objets et cosmétiques`;
  const grid = $('collectionGrid');
  grid.replaceChildren();
  for (const entry of filtered) {
    const unlocked = earned.has(entry.name);
    const slot = equipSlotForName(entry.name);
    const isEquipped = !!slot && eq[slot] === entry.name;
    const card = document.createElement('article');
    card.className = `collect-card${unlocked ? '' : ' locked'}${isEquipped ? ' equipped' : ''}`;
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

    if (unlocked && slot) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isEquipped ? 'primary' : '';
      btn.textContent = isEquipped ? 'Équipé ✓' : 'Équiper';
      btn.onclick = () => {
        if (eq[slot] === entry.name) delete eq[slot];
        else eq[slot] = entry.name;
        viewer.equipped = eq;
        viewer.mode = 'avatar';
        $('modeAvatarBtn')?.classList.add('active');
        $('modeWorldBtn')?.classList.remove('active');
        $('sceneTitle').textContent = 'Mon explorateur';
        viewer.rebuild();
        persistState();
        renderCollection();
      };
      card.append(btn);
    }
    grid.append(card);
  }
}

async function renderAdminPanel() {
  if (auth.user?.role !== 'admin') return;
  const usersHost = $('adminUsersList');
  const invitesHost = $('adminInvitesList');
  usersHost.replaceChildren();
  invitesHost.replaceChildren();
  try {
    const [users, invites] = await Promise.all([adminListUsers(), adminListInvites()]);

    for (const u of users) {
      const row = document.createElement('div');
      row.className = 'admin-row';

      const meta = document.createElement('div');
      meta.className = 'admin-meta';
      const titleLine = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = u.username;
      titleLine.append(strong);

      const stBadge = document.createElement('span');
      stBadge.className = `badge badge-${u.status === 'active' ? 'active' : u.status === 'pending' ? 'pending' : 'disabled'}`;
      stBadge.textContent = u.status === 'active' ? 'Actif' : u.status === 'pending' ? 'En attente' : 'Désactivé';
      titleLine.append(stBadge);

      if (u.role === 'admin') {
        const rBadge = document.createElement('span');
        rBadge.className = 'badge badge-admin';
        rBadge.textContent = 'Admin';
        titleLine.append(rBadge);
      }

      const sub = document.createElement('small');
      sub.className = 'muted';
      sub.textContent = u.id === auth.user.id ? 'Ton compte' : `Créé le ${new Date(u.created_at * 1000).toLocaleDateString('fr-FR')}`;
      meta.append(titleLine, sub);
      row.append(meta);

      if (u.id !== auth.user.id) {
        const actions = document.createElement('div');
        actions.className = 'controls';
        if (u.status !== 'active') {
          const approve = document.createElement('button');
          approve.type = 'button';
          approve.className = 'primary';
          approve.textContent = u.status === 'pending' ? 'Valider' : 'Réactiver';
          approve.onclick = async () => {
            await adminSetUserStatus(u.id, 'active');
            showToast(`${u.username} activé.`);
            renderAdminPanel();
          };
          actions.append(approve);
        } else {
          const disable = document.createElement('button');
          disable.type = 'button';
          disable.textContent = 'Désactiver';
          disable.onclick = async () => {
            await adminSetUserStatus(u.id, 'disabled');
            showToast(`${u.username} désactivé.`);
            renderAdminPanel();
          };
          actions.append(disable);
        }

        const toggleRole = document.createElement('button');
        toggleRole.type = 'button';
        toggleRole.textContent = u.role === 'admin' ? 'Passer utilisateur' : 'Passer admin';
        toggleRole.onclick = async () => {
          await adminSetUserRole(u.id, u.role === 'admin' ? 'user' : 'admin');
          renderAdminPanel();
        };
        actions.append(toggleRole);

        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = 'Supprimer';
        del.onclick = async () => {
          if (!confirm(`Supprimer le compte ${u.username} et sa progression ?`)) return;
          await adminDeleteUser(u.id);
          showToast(`${u.username} supprimé.`);
          renderAdminPanel();
        };
        actions.append(del);
        row.append(actions);
      }
      usersHost.append(row);
    }

    if (!invites.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Aucun code d’invitation généré.';
      invitesHost.append(empty);
    } else {
      for (const inv of invites) {
        const row = document.createElement('div');
        row.className = 'admin-row';
        const meta = document.createElement('div');
        meta.className = 'admin-meta';
        const codeEl = document.createElement('span');
        codeEl.className = 'code-pill';
        codeEl.textContent = inv.code;
        const info = document.createElement('small');
        info.className = 'muted';
        const stateText = inv.used
          ? `Utilisé par ${inv.used_by || 'un utilisateur'}`
          : inv.expired
            ? 'Expiré'
            : `Disponible · rôle ${inv.role}`;
        info.textContent = stateText;
        meta.append(codeEl, info);

        const actions = document.createElement('div');
        actions.className = 'controls';
        if (!inv.used && !inv.expired) {
          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.textContent = 'Copier';
          copyBtn.onclick = async () => {
            try {
              await navigator.clipboard.writeText(inv.code);
              showToast('Code copié.');
            } catch {
              showToast(inv.code);
            }
          };
          actions.append(copyBtn);
        }
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.textContent = 'Supprimer';
        delBtn.onclick = async () => {
          await adminDeleteInvite(inv.code);
          renderAdminPanel();
        };
        actions.append(delBtn);
        row.append(meta, actions);
        invitesHost.append(row);
      }
    }
  } catch (err) {
    showToast(err.message);
  }
}

function showRewardUnlockedModal(modId, unlocked) {
  if (!unlocked?.length) return;
  viewer.celebrating = true;
  const [backdrop, sheet] = journey.createModal();
  const ey = document.createElement('small');
  ey.className = 'eyebrow';
  ey.textContent = `MODULE ${modId} VALIDÉ · RÉCOMPENSE DÉBLOQUÉE`;
  const h2 = document.createElement('h2');
  h2.textContent = unlocked.join(' & ');
  sheet.append(ey, h2);

  for (const name of unlocked) {
    const thumb = viewer.initialized ? viewer.renderRewardThumb(name) : '';
    if (thumb) {
      const img = document.createElement('img');
      img.className = 'reward-modal-thumb';
      img.src = thumb;
      img.alt = name;
      sheet.append(img);
    }
    const p = document.createElement('p');
    p.textContent = rewardsMeta?.descriptions?.[name] || `${name} est maintenant disponible dans Monde & Personnage.`;
    sheet.append(p);
  }

  const row = document.createElement('div');
  row.className = 'controls';
  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.textContent = 'Voir dans Monde & Personnage';
  viewBtn.onclick = () => {
    backdrop.remove();
    navigate('character');
  };
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'primary';
  okBtn.textContent = 'Continuer (+50 XP)';
  okBtn.onclick = () => backdrop.remove();
  row.append(viewBtn, okBtn);
  sheet.append(row);
}

function showExplorerTutorial() {
  const [backdrop, sheet] = journey.createModal();
  let step = 0;
  const draw = () => {
    sheet.replaceChildren();
    const ey = document.createElement('small');
    ey.className = 'eyebrow';
    ey.textContent = 'TUTORIEL EXPLORATEUR';
    sheet.append(ey);

    if (step === 0) {
      const h2 = document.createElement('h2');
      h2.textContent = 'Une langue. Un monde. Un avenir.';
      const p = document.createElement('p');
      p.textContent = '1. Choisis une langue pour personnaliser ton parcours (métier, diagnostic A0→C1). 2. Valide tes modules pour construire les monuments de chaque pays en 3D et débloquer tenues, objets et animations.';
      sheet.append(h2, p);
    } else {
      const h2 = document.createElement('h2');
      h2.textContent = 'Personnalise ton explorateur';
      const p = document.createElement('p');
      p.textContent = 'Choisis tes couleurs de départ (modifiables à tout moment dans Monde & Personnage).';
      const colors = document.createElement('div');
      colors.className = 'avatar-colors';
      for (const [key, label] of [['skin', 'Teint'], ['shirt', 'Tenue'], ['hair', 'Cheveux']]) {
        const lbl = document.createElement('label');
        lbl.textContent = label + ' ';
        const inp = document.createElement('input');
        inp.type = 'color';
        inp.value = state.appearance[key] || '#50685c';
        inp.oninput = (e) => {
          state.appearance[key] = e.target.value;
          applyLoadedState();
          viewer.rebuild();
          persistState();
        };
        lbl.append(inp);
        colors.append(lbl);
      }
      sheet.append(h2, p, colors);
    }

    const row = document.createElement('div');
    row.className = 'controls';
    if (step === 0) {
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'primary';
      next.textContent = 'Personnaliser mon explorateur ›';
      next.onclick = () => { step = 1; draw(); };
      row.append(next);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = step === 1 ? 'primary' : '';
    close.textContent = step === 1 ? 'C’est parti !' : 'Fermer';
    close.onclick = () => backdrop.remove();
    row.append(close);
    sheet.append(row);
  };
  draw();
}

function applyLoadedState() {
  $('xpBadge').textContent = `✦ ${state.xp || 0} XP`;
  viewer.skinColor = state.appearance.skin;
  viewer.shirtColor = state.appearance.shirt;
  viewer.hairColor = state.appearance.hair || '#2c221e';
  viewer.equipped = state.appearance.equipped || { body: 'T-shirt', legs: 'Pantalon', feet: 'Baskets' };
  viewer.celebrationIndex = findAnimationIndex(state.appearance.celebration || 'Bellingham');
  $('skinColor').value = state.appearance.skin;
  $('shirtColor').value = state.appearance.shirt;
  if ($('hairColor')) $('hairColor').value = viewer.hairColor;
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
  viewer.onProjectPins = (projected) => {
    for (const [id, node] of explorerPinNodes.entries()) {
      const hit = projected.find((p) => p.id === id);
      if (!hit || !hit.visible) {
        node.classList.add('hidden');
        continue;
      }
      node.classList.remove('hidden');
      node.style.transform = `translate3d(${Math.round(hit.x)}px, ${Math.round(hit.y)}px, 0) translate(-50%, -100%)`;
    }
  };
  applyColorTheme(getPreferredTheme());
  $('themeToggleBtn').onclick = () => {
    const cur = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    applyColorTheme(cur === 'dark' ? 'light' : 'dark');
  };
  journey = new CourseJourney({
    courseHost: $('courseHost'),
    onboardHost: $('onboardHost'),
    state,
    rewardsMeta,
    onProgressChange: () => {
      $('xpBadge').textContent = `✦ ${state.xp || 0} XP`;
      updateSidebarSummary();
      syncWorldExplorer();
      persistState();
    },
    onToast: showToast,
    onRewardUnlocked: (modId, unlocked) => showRewardUnlockedModal(modId, unlocked),
  });
  applyLoadedState();

  $('tabLoginBtn').onclick = () => setAuthTab('login');
  $('tabRegisterBtn').onclick = () => setAuthTab('register');
  $('authForm').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = $('authError');
    const okEl = $('authSuccess');
    errEl.classList.add('hidden');
    okEl.classList.add('hidden');
    if (auth.mode === 'static') {
      errEl.textContent = 'Connexion impossible en mode fichier statique : lance le serveur Rust (docker compose up).';
      errEl.classList.remove('hidden');
      return;
    }
    const username = $('authUsername').value.trim();
    const password = $('authPassword').value;
    const inviteCode = $('authInvite').value.trim();
    $('authSubmitBtn').disabled = true;
    try {
      if (authMode === 'login') {
        const user = await loginUser(username, password);
        $('authPassword').value = '';
        await onAuthenticated(user);
      } else {
        const res = await registerUser(username, password, inviteCode);
        $('authPassword').value = '';
        $('authInvite').value = '';
        if (res.pending) {
          okEl.textContent = res.message;
          okEl.classList.remove('hidden');
        } else {
          await onAuthenticated(res);
        }
      }
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      $('authSubmitBtn').disabled = false;
    }
  };

  $('inviteCreateForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const inv = await adminCreateInvite($('inviteDaysSelect').value, $('inviteRoleSelect').value);
      showToast(`Code généré : ${inv.code}`);
      renderAdminPanel();
    } catch (err) {
      showToast(err.message);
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

  $('tutorialBtn').onclick = () => showExplorerTutorial();

  $('expLangSelect').onchange = (e) => {
    state.activeLang = e.target.value;
    viewer.region = 'all';
    syncWorldExplorer();
    renderExplorerHUD();
    updateTheme('explorer');
    viewer.rebuild(true);
    persistState();
  };
  $('expMapToggleBtn').onclick = () => focusExplorerRegion(null);
  $('expRecenterBtn').onclick = () => viewer.recenter();
  $('expZoomInBtn').onclick = () => viewer.zoomBy(0.78);
  $('expZoomOutBtn').onclick = () => viewer.zoomBy(1.28);
  $('expNightBtn').onclick = () => {
    viewer.night = !viewer.night;
    viewer.applyLighting();
    renderExplorerHUD();
  };
  $('expToCharacterBtn').onclick = () => navigate('character');
  $('expToProgressBtn').onclick = () => navigate('progress');
  $('expContinueBtn').onclick = async () => {
    const code = state.activeLang && EXPLORER_WORLDS[state.activeLang] ? state.activeLang : 'pt';
    await selectLanguage(code);
  };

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
  $('recenterBtn').onclick = () => viewer.recenter();
  $('nightBtn').onclick = () => {
    viewer.night = !viewer.night;
    viewer.applyLighting();
  };
  $('celebrateBtn').onclick = () => {
    viewer.celebrating = !viewer.celebrating;
    $('celebrateBtn').classList.toggle('active', viewer.celebrating);
    if (viewer.celebrating && viewer.mode !== 'avatar') {
      viewer.mode = 'avatar';
      $('modeAvatarBtn').classList.add('active');
      $('modeWorldBtn').classList.remove('active');
      $('sceneTitle').textContent = 'Mon explorateur';
      viewer.rebuild(true);
    }
  };
  $('worldDestSelect').onchange = (e) => {
    state.activeLang = e.target.value;
    syncWorldExplorer();
    viewer.rebuild(true);
    persistState();
  };
  $('worldRegionSelect').onchange = () => {
    syncWorldExplorer();
    viewer.rebuild(true);
  };
  $('tabCosmeticsBtn').onclick = () => { characterTab = 'cos'; renderCharacterTabs(); };
  $('tabAnimationsBtn').onclick = () => { characterTab = 'ani'; renderCharacterTabs(); };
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
  $('hairColor').oninput = (e) => {
    state.appearance.hair = e.target.value;
    viewer.hairColor = e.target.value;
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
    sheet.append(h2, info);

    if (auth.authenticated) {
      const pwSection = document.createElement('section');
      pwSection.className = 'card-box';
      const pwTitle = document.createElement('h3');
      pwTitle.textContent = 'Changer mon mot de passe';
      const form = document.createElement('form');
      form.className = 'stack';

      const makePwInput = (labelText, autocomplete, minLen = 8) => {
        const lbl = document.createElement('label');
        lbl.textContent = labelText;
        const inp = document.createElement('input');
        inp.type = 'password';
        inp.autocomplete = autocomplete;
        inp.required = true;
        if (minLen) inp.minLength = minLen;
        inp.maxLength = 128;
        lbl.append(inp);
        form.append(lbl);
        return inp;
      };

      const curInp = makePwInput('Mot de passe actuel', 'current-password', 1);
      const newInp = makePwInput('Nouveau mot de passe (8 car. min.)', 'new-password', 8);
      const confInp = makePwInput('Confirmer le nouveau mot de passe', 'new-password', 8);

      const errMsg = document.createElement('p');
      errMsg.className = 'feedback-err hidden';
      errMsg.setAttribute('role', 'alert');
      const okMsg = document.createElement('p');
      okMsg.className = 'feedback-ok hidden';
      okMsg.setAttribute('role', 'status');

      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'primary';
      submitBtn.textContent = 'Mettre à jour le mot de passe';

      form.onsubmit = async (e) => {
        e.preventDefault();
        errMsg.classList.add('hidden');
        okMsg.classList.add('hidden');
        if (newInp.value !== confInp.value) {
          errMsg.textContent = 'Les nouveaux mots de passe ne correspondent pas.';
          errMsg.classList.remove('hidden');
          return;
        }
        submitBtn.disabled = true;
        try {
          const res = await changePassword(curInp.value, newInp.value);
          curInp.value = '';
          newInp.value = '';
          confInp.value = '';
          okMsg.textContent = res.message || 'Mot de passe mis à jour.';
          okMsg.classList.remove('hidden');
          showToast('Mot de passe mis à jour.');
        } catch (err) {
          errMsg.textContent = err.message;
          errMsg.classList.remove('hidden');
        } finally {
          submitBtn.disabled = false;
        }
      };

      form.append(errMsg, okMsg, submitBtn);
      pwSection.append(pwTitle, form);
      sheet.append(pwSection);
    }

    const backupSection = document.createElement('section');
    backupSection.className = 'card-box backup-section';
    const bTitle = document.createElement('h3');
    bTitle.textContent = 'Sauvegarde portable (JSON)';
    const bHint = document.createElement('p');
    bHint.className = 'muted';
    bHint.textContent = 'Exporte ou restaure ta progression et ton explorateur au format Lingua.';
    const bRow = document.createElement('div');
    bRow.className = 'controls';
    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.textContent = 'Exporter sauvegarde JSON';
    exportBtn.onclick = () => {
      const payload = {
        app: 'Lingua',
        schema: 2,
        exportedAt: new Date().toISOString(),
        state,
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `lingua-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Sauvegarde JSON exportée.');
    };
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.textContent = 'Importer sauvegarde JSON';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'application/json,.json';
    fileInput.className = 'hidden';
    importBtn.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const imported = parsed?.app === 'Lingua' && parsed?.state && typeof parsed.state === 'object' ? parsed.state : null;
        if (!imported || typeof imported.progress !== 'object') {
          throw new Error('Fichier de sauvegarde Lingua invalide.');
        }
        state = { ...defaultState(), ...imported };
        applyLoadedState();
        updateSidebarSummary();
        persistState();
        backdrop.remove();
        showToast('Sauvegarde restaurée et synchronisée.');
      } catch (err) {
        showToast(err.message || 'Import impossible.');
      }
    };
    bRow.append(exportBtn, importBtn, fileInput);
    backupSection.append(bTitle, bHint, bRow);
    sheet.append(backupSection);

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
    sheet.append(row);
  };

  setAuthTab('login');
  renderHomeGrid();
  updateAuthUI();
  if (!(auth.mode === 'server' && !auth.authenticated)) {
    navigate('home');
  }
}

boot();
