import { speak, createVoiceSelector, attachOralControls } from '../core/audio.js';
import {
  getWritingSummary,
  renderWritingHome,
  renderWritingLesson,
} from './writing.js';
import {
  gradeAnswer,
  isEquivalent,
  buildGapPrompt,
  buildClozePrompt,
  reviewOpenResponse,
  isExamPassed,
} from './grading.js';

const DOMAIN_VOCAB = {
  'Data et IA': {
    pt: [['dados', 'données'], ['projeto', 'projet'], ['modelo', 'modèle'], ['Eu trabalho com dados.', 'Je travaille avec des données.'], ['Eu gosto de tecnologia.', 'J’aime la technologie.']],
    es: [['datos', 'données'], ['proyecto', 'projet'], ['modelo', 'modèle'], ['Trabajo con datos.', 'Je travaille avec des données.'], ['Me gusta la tecnología.', 'J’aime la technologie.']],
    en: [['data', 'données'], ['project', 'projet'], ['model', 'modèle'], ['I work with data.', 'Je travaille avec des données.'], ['I enjoy technology.', 'J’aime la technologie.']],
    ja: [['データ (dēta)', 'données'], ['プロジェクト (purojekuto)', 'projet'], ['モデル (moderu)', 'modèle'], ['私はデータを分析します。', 'J’analyse des données.'], ['テクノロジーが好きです。', 'J’aime la technologie.']],
  },
  'Informatique et cybersécurité': {
    pt: [['software', 'logiciel'], ['segurança', 'sécurité'], ['rede', 'réseau'], ['Eu trabalho com segurança digital.', 'Je travaille en cybersécurité.'], ['Eu protejo os sistemas.', 'Je protège les systèmes.']],
    es: [['software', 'logiciel'], ['seguridad', 'sécurité'], ['red', 'réseau'], ['Trabajo en ciberseguridad.', 'Je travaille en cybersécurité.'], ['Protejo los sistemas.', 'Je protège les systèmes.']],
    en: [['software', 'logiciel'], ['security', 'sécurité'], ['network', 'réseau'], ['I work in cybersecurity.', 'Je travaille en cybersécurité.'], ['I protect systems and data.', 'Je protège les systèmes et données.']],
    ja: [['システム (shisutemu)', 'système'], ['セキュリティ (sekyuriti)', 'sécurité'], ['ネットワーク (nettowāku)', 'réseau'], ['システムを守ります。', 'Je protège les systèmes.'], ['毎日テストします。', 'Je teste chaque jour.']],
  },
  'Finance et comptabilité': {
    pt: [['dinheiro', 'argent'], ['conta', 'compte'], ['custo', 'coût'], ['Eu trabalho com finanças.', 'Je travaille dans la finance.'], ['Eu analiso o orçamento.', 'J’analyse le budget.']],
    es: [['dinero', 'argent'], ['cuenta', 'compte'], ['coste', 'coût'], ['Trabajo en finanzas.', 'Je travaille dans la finance.'], ['Analizo el presupuesto.', 'J’analyse le budget.']],
    en: [['budget', 'budget'], ['account', 'compte'], ['cost', 'coût'], ['I work in finance.', 'Je travaille dans la finance.'], ['I review quarterly accounts.', 'J’examine les comptes trimestriels.']],
    ja: [['会計 (kaikei)', 'comptabilité'], ['予算 (yosan)', 'budget'], ['費用 (hiyō)', 'coût'], ['会計の仕事をしています。', 'Je travaille en comptabilité.'], ['予算を確認します。', 'Je vérifie le budget.']],
  },
  'Commerce et marketing': {
    pt: [['cliente', 'client'], ['produto', 'produit'], ['venda', 'vente'], ['Eu trabalho com vendas.', 'Je travaille dans la vente.'], ['Eu gosto de marketing.', 'J’aime le marketing.']],
    es: [['cliente', 'client'], ['producto', 'produit'], ['venta', 'vente'], ['Trabajo en ventas.', 'Je travaille dans la vente.'], ['Me gusta el marketing.', 'J’aime le marketing.']],
    en: [['client', 'client'], ['product', 'produit'], ['campaign', 'campagne'], ['I work with clients.', 'Je travaille avec des clients.'], ['I launch product campaigns.', 'Je lance des campagnes produit.']],
    ja: [['お客様 (okyakusama)', 'client'], ['製品 (seihin)', 'produit'], ['販売 (hanbai)', 'vente'], ['お客様と話します。', 'Je parle avec les clients.'], ['新しい製品を紹介します。', 'Je présente un nouveau produit.']],
  },
  'Art et création': {
    pt: [['arte', 'art'], ['música', 'musique'], ['obra', 'œuvre'], ['Eu trabalho com arte.', 'Je travaille dans l’art.'], ['Eu gosto de design.', 'J’aime le design.']],
    es: [['arte', 'art'], ['música', 'musique'], ['obra', 'œuvre'], ['Trabajo en arte y diseño.', 'Je travaille dans l’art et le design.'], ['Me gusta la música.', 'J’aime la musique.']],
    en: [['art', 'art'], ['design', 'design'], ['studio', 'atelier'], ['I work in creative design.', 'Je travaille dans le design créatif.'], ['I explore visual arts.', 'J’explore les arts visuels.']],
    ja: [['デザイン (dezain)', 'design'], ['音楽 (ongaku)', 'musique'], ['作品 (sakuhin)', 'œuvre'], ['デザインを作ります。', 'Je crée des designs.'], ['日本の美術が好きです。', 'J’aime l’art japonais.']],
  },
  Autre: {
    pt: [['trabalho', 'travail'], ['empresa', 'entreprise'], ['equipe', 'équipe'], ['Eu trabalho em uma empresa.', 'Je travaille dans une entreprise.'], ['Eu gosto do meu trabalho.', 'J’aime mon travail.']],
    es: [['trabajo', 'travail'], ['empresa', 'entreprise'], ['equipo', 'équipe'], ['Trabajo en una empresa.', 'Je travaille dans une entreprise.'], ['Me gusta mi trabajo.', 'J’aime mon travail.']],
    en: [['work', 'travail'], ['company', 'entreprise'], ['team', 'équipe'], ['I work in a team.', 'Je travaille en équipe.'], ['I enjoy learning.', 'J’aime apprendre.']],
    ja: [['仕事 (shigoto)', 'travail'], ['会社 (kaisha)', 'entreprise'], ['チーム (chīmu)', 'équipe'], ['会社で働いています。', 'Je travaille en entreprise.'], ['チームと協力します。', 'Je collabore avec l’équipe.']],
  },
};

export class CourseJourney {
  constructor({ courseHost, onboardHost, state, rewardsMeta, onProgressChange, onToast, onRewardUnlocked }) {
    this.courseHost = courseHost;
    this.onboardHost = onboardHost;
    this.state = state;
    this.rewardsMeta = rewardsMeta;
    this.onProgressChange = onProgressChange;
    this.onToast = onToast;
    this.onRewardUnlocked = onRewardUnlocked;

    this.pack = null;
    this.screen = 'home'; // 'home' | 'level' | 'module' | 'writing'
    this.levelIdx = 0;
    this.moduleId = 1;
    this.tabIdx = -1;
    this.writingLessonIdx = -1;
  }

  setPack(pack) {
    this.pack = pack;
    this.screen = 'home';
    this.levelIdx = 0;
    this.moduleId = 1;
    this.tabIdx = -1;
    this.writingLessonIdx = -1;
  }

  langProgress() {
    const code = this.pack.code;
    return (this.state.progress[code] ??= { passed: {}, records: {} });
  }

  isPassed(id) {
    return !!this.langProgress().passed[String(id)];
  }

  completedChain() {
    let n = 0;
    const total = this.pack.modules.length;
    while (n < total && this.isPassed(n + 1)) n++;
    return n;
  }

  canAccess(id) {
    const done = this.completedChain();
    if (id >= 101) {
      const secret = this.pack.secrets.find((s) => s.id === id);
      return !!secret && done >= secret.unlockAt;
    }
    return id >= 1 && id <= this.pack.modules.length && id <= done + 1;
  }

  recordFor(id) {
    const lp = this.langProgress();
    return (lp.records[String(id)] ??= { done: {}, answers: {}, examStep: 0 });
  }

  isFrenchMode() {
    return this.state.immersion[this.pack.code]?.mode === 'fr';
  }

  hasSeenLevelGuide(levelIdx) {
    return (this.state.immersion[this.pack.code]?.seen || []).includes(levelIdx);
  }

  markModulePassed(id) {
    const lp = this.langProgress();
    const already = !!lp.passed[String(id)];
    lp.passed[String(id)] = true;
    if (!already) {
      this.state.xp = (this.state.xp || 0) + 50;
      const unlocked = this.rewardsForModule(id);
      if (unlocked.length) {
        this.onToast(`Module ${id} validé · Récompense débloquée : ${unlocked.join(', ')}`);
        this.onRewardUnlocked?.(id, unlocked);
      } else {
        this.onToast(`Module ${id} validé · +50 XP`);
      }
    }
    this.onProgressChange();
  }

  rewardsForModule(id) {
    const common = this.rewardsMeta.commonSchedule || [];
    const local = this.pack.rewards?.local || [];
    const out = [];
    if (id === 1) out.push(...common.slice(0, 2));
    else if (id <= 17 && common[id]) out.push(common[id]);
    if (id >= 2 && id <= local.length + 1) out.push(local[id - 2]);
    if (id >= 101) {
      const sec = this.pack.secrets.find((s) => s.id === id);
      if (sec?.reward) out.push(sec.reward);
    }
    return [...new Set(out.filter(Boolean))];
  }

  render() {
    if (!this.pack) return;
    if (!this.pack.enabled || !this.pack.modules?.length) {
      this.onboardHost.classList.add('hidden');
      this.courseHost.replaceChildren();
      this.el(this.courseHost, 'h2', `${this.pack.flag} ${this.pack.name} · Coming soon`);
      this.el(this.courseHost, 'p', 'Ce pack linguistique est prêt à être complété dans data/languages/.');
      return;
    }

    if (!this.state.profiles[this.pack.code]) {
      this.openOnboarding();
      return;
    }
    this.onboardHost.classList.add('hidden');

    if (this.screen === 'writing') {
      if (!this.pack.writingLessons?.length) this.screen = 'home';
      else {
        this.renderWriting();
        return;
      }
    }
    if (this.screen === 'module') {
      if (!this.canAccess(this.moduleId)) this.screen = 'home';
      else {
        this.renderModule();
        return;
      }
    }
    if (this.screen === 'level') {
      this.renderLevel();
      return;
    }
    this.renderHome();
  }

  openOnboarding() {
    this.courseHost.replaceChildren();
    const host = this.onboardHost;
    host.classList.remove('hidden');
    const pack = this.pack;
    const flow = {
      step: 0,
      q: 0,
      correct: 0,
      answers: [],
      profile: {
        domain: '',
        job: '',
        goal: '',
        time: '3–5 h',
        level: 'A0',
        ...(this.state.profiles[pack.code] || {}),
      },
    };

    const draw = () => {
      host.replaceChildren();
      this.el(host, 'small', `${pack.flag} ${pack.fullName.toUpperCase()} · PERSONNALISATION`);
      if (flow.step === 0) {
        this.el(host, 'h2', 'Apprendre en explorant');
        this.el(host, 'p', 'Un parcours générique progressif du A1 au C1 professionnel : leçons, vocabulaire, exercices, labo, compréhension orale, expression orale et examens.');
        this.btn(host, 'Continuer', () => { flow.step = 1; draw(); }, true);
      } else if (flow.step === 1) {
        this.el(host, 'h2', 'Ton contexte');
        this.field(host, 'Domaine professionnel', flow.profile, 'domain', [
          '', 'Data et IA', 'Informatique et cybersécurité', 'Finance et comptabilité', 'Commerce et marketing', 'Art et création', 'Autre',
        ]);
        this.field(host, 'Métier précis', flow.profile, 'job');
        this.field(host, 'Objectif', flow.profile, 'goal', ['', 'Voyage', 'Vie quotidienne', 'Carrière', 'Études', 'Installation à l’étranger']);
        this.field(host, 'Temps par semaine', flow.profile, 'time', ['1–2 h', '3–5 h', '5–7 h', '8 h et plus']);
        this.btn(host, 'Continuer', () => { flow.step = 2; draw(); }, true);
      } else if (flow.step === 2) {
        this.el(host, 'h2', 'Quel est ton niveau ?');
        this.btn(host, 'Je débute totalement · A0', () => {
          flow.profile.level = 'A0';
          flow.step = 4;
          draw();
        }, true);
        this.btn(host, 'Je connais déjà la langue · Diagnostic', () => {
          flow.step = 3;
          draw();
        });
      } else if (flow.step === 3) {
        const bank = pack.diagnostic || [];
        if (!bank.length) {
          this.el(host, 'h2', 'Diagnostic à venir');
          this.el(host, 'p', 'Le diagnostic de cette langue n’est pas encore rédigé. Le parcours complet reste disponible.');
          this.btn(host, 'Continuer sans diagnostic', () => { flow.step = 4; draw(); }, true);
        } else {
          const q = bank[flow.q];
          this.el(host, 'small', `Question ${flow.q + 1} / ${bank.length}`);
          const prog = this.el(host, 'progress', '');
          prog.max = bank.length;
          prog.value = flow.q;
          this.el(host, 'h2', q[0]);
          const answer = (choiceIdx) => {
            const ok = choiceIdx === q[2];
            flow.answers.push(ok);
            if (ok) flow.correct++;
            flow.q++;
            if (flow.q === bank.length || (flow.q >= 4 && flow.answers.slice(-3).every((x) => !x))) {
              let streak = 0;
              while (streak < flow.answers.length && flow.answers[streak]) streak++;
              flow.profile.level = streak >= 10 ? 'B2' : streak >= 8 ? 'B1' : streak >= 6 ? 'A2' : streak >= 3 ? 'A1' : 'A0';
              flow.profile.diagnostic = { correct: flow.correct, total: flow.q };
              flow.step = 4;
            }
            draw();
          };
          const stack = this.el(host, 'div', '');
          stack.className = 'stack';
          q[1].forEach((opt, idx) => this.btn(stack, opt, () => answer(idx)));
          this.btn(stack, 'Je ne sais pas', () => answer(-1));
        }
      } else {
        this.el(host, 'h2', 'Ton parcours recommandé');
        this.el(host, 'p', `Niveau estimé : ${flow.profile.level} · ${flow.profile.time} par semaine.`);
        const nextMap = { A1: 'A2', A2: 'B1', B1: 'B2', B2: 'C1' };
        this.el(host, 'p', flow.profile.level === 'A0'
          ? 'Parcours complet à partir de A1.'
          : `Point de départ recommandé : ${nextMap[flow.profile.level] || 'A1'}. Les modules antérieurs restent accessibles.`);
        this.btn(host, 'Commencer mon parcours', () => {
          this.state.profiles[pack.code] = flow.profile;
          this.onProgressChange();
          host.classList.add('hidden');
          this.render();
        }, true);
      }

      if (flow.step > 0) {
        const nav = this.el(host, 'div', '');
        nav.className = 'controls';
        this.btn(nav, '‹ Retour', () => {
          if (flow.step === 3) { flow.q = 0; flow.correct = 0; flow.answers = []; }
          flow.step = flow.step === 4 ? 2 : flow.step - 1;
          draw();
        });
      }
    };
    draw();
  }

  renderHome() {
    const h = this.courseHost;
    h.replaceChildren();
    const pack = this.pack;
    const profile = this.state.profiles[pack.code];
    const total = pack.modules.length;
    const done = this.completedChain();

    const pCard = this.el(h, 'section', '');
    pCard.className = 'card-box';
    this.el(pCard, 'h3', 'Mon parcours personnalisé');
    this.el(pCard, 'p', `Niveau estimé : ${profile.level} · ${profile.time}${profile.job ? ` · ${profile.job}` : ''}`);
    const pRow = this.el(pCard, 'div', '');
    pRow.className = 'controls';
    this.btn(pRow, 'Revoir le profil et diagnostic', () => this.openOnboarding());
    if (profile.level !== 'A0') {
      const targetIdx = { A1: 1, A2: 2, B1: 3, B2: 4 }[profile.level] || 0;
      this.btn(pRow, 'Accéder au niveau recommandé', () => {
        this.levelIdx = targetIdx;
        this.screen = 'level';
        this.render();
      }, true);
    }

    this.el(h, 'h2', `${pack.flag} ${pack.fullName}`);
    this.el(h, 'p', `${done} / ${total} modules validés`);
    const prog = this.el(h, 'progress', '');
    prog.max = total;
    prog.value = done;

    if (pack.writingLessons?.length) {
      const wSum = getWritingSummary(pack, this.langProgress());
      const wBox = this.el(h, 'section', '');
      wBox.className = 'card-box writing-banner-card';
      this.el(wBox, 'h3', '✍ Atelier d’écriture · かな・漢字');
      this.el(
        wBox,
        'p',
        `Hiragana, katakana et premiers kanji avec grille de tracé interactive et audio (${wSum.doneLessons}/${wSum.totalLessons} leçons · ${wSum.practicedChars}/${wSum.totalChars} tracés).`
      );
      this.btn(wBox, 'Ouvrir l’atelier d’écriture', () => {
        this.writingLessonIdx = -1;
        this.screen = 'writing';
        this.render();
      }, true);
    }

    const stack = this.el(h, 'div', '');
    stack.className = 'stack';
    let startId = 1;
    pack.levels.forEach((lv, idx) => {
      const passedInLv = Array.from({ length: lv.count }, (_, z) => this.isPassed(startId + z)).filter(Boolean).length;
      const firstId = startId;
      this.btn(stack, `${lv.code} · ${lv.name} — ${passedInLv}/${lv.count} modules`, () => {
        this.levelIdx = idx;
        this.screen = 'level';
        if (this.canAccess(firstId) && !this.hasSeenLevelGuide(idx)) {
          this.showLevelGuide(idx, false, () => this.render());
        } else {
          this.render();
        }
      });
      startId += lv.count;
    });

    const unlockedSecrets = (pack.secrets || []).filter((s) => done >= s.unlockAt);
    if (unlockedSecrets.length) {
      this.el(h, 'h3', 'Parcours secrets découverts');
      const sStack = this.el(h, 'div', '');
      sStack.className = 'stack';
      for (const sec of unlockedSecrets) {
        this.btn(sStack, `${sec.title}${this.isPassed(sec.id) ? ' ✓' : ''}`, () => {
          this.moduleId = sec.id;
          this.tabIdx = -1;
          this.screen = 'module';
          this.render();
        });
      }
    }
  }

  renderWriting() {
    const pack = this.pack;
    const lp = this.langProgress();
    if (this.writingLessonIdx < 0) {
      renderWritingHome({
        host: this.courseHost,
        pack,
        langProgress: lp,
        onBack: () => {
          this.screen = 'home';
          this.render();
        },
        onOpenLesson: (idx) => {
          this.writingLessonIdx = idx;
          this.render();
        },
      });
      return;
    }

    renderWritingLesson({
      host: this.courseHost,
      pack,
      lessonIdx: this.writingLessonIdx,
      voiceUri: this.state.voices[pack.locale],
      langProgress: lp,
      onProgressChange: () => this.onProgressChange(),
      onToast: this.onToast,
      onAwardXp: (pts) => {
        this.state.xp = (this.state.xp || 0) + pts;
      },
      onBackToList: () => {
        this.writingLessonIdx = -1;
        this.render();
      },
      onNextLesson: (nextIdx) => {
        this.writingLessonIdx = nextIdx;
        this.render();
      },
    });
  }

  renderLevel() {
    const h = this.courseHost;
    h.replaceChildren();
    const pack = this.pack;
    const lv = pack.levels[this.levelIdx];
    const startOffset = pack.levels.slice(0, this.levelIdx).reduce((a, b) => a + b.count, 0);

    this.btn(h, '‹ Formation', () => { this.screen = 'home'; this.render(); });
    this.el(h, 'h2', `${lv.code} · ${lv.name}`);

    if (this.canAccess(startOffset + 1)) {
      this.btn(h, `Langue des consignes : ${this.isFrenchMode() ? 'Français' : 'Immersion progressive'} · Modifier`, () => {
        this.showLevelGuide(this.levelIdx, true, () => this.render());
      });
    }

    const stack = this.el(h, 'div', '');
    stack.className = 'stack';
    for (let j = 1; j <= lv.count; j++) {
      const mod = pack.modules[startOffset + j - 1];
      const accessible = this.canAccess(mod.id);
      const passed = this.isPassed(mod.id);
      const label = `Module ${mod.id} · ${mod.title}${!accessible ? ' · 🔒 Verrouillé' : passed ? ' ✓ Validé' : ' · Disponible'}`;
      const b = this.btn(stack, label, () => {
        if (!accessible) return;
        this.moduleId = mod.id;
        this.tabIdx = -1;
        this.screen = 'module';
        this.render();
      });
      b.disabled = !accessible;
    }
  }

  showLevelGuide(levelIdx, again, after) {
    if (!again && this.hasSeenLevelGuide(levelIdx)) { after(); return; }
    const guide = this.rewardsMeta.guide60[levelIdx];
    const pref = (this.state.immersion[this.pack.code] ??= { mode: 'auto', seen: [] });
    const [backdrop, sheet] = this.createModal();
    this.el(sheet, 'small', `TON PARCOURS · ${this.pack.fullName}`);
    this.el(sheet, 'h2', guide[0]);
    this.el(sheet, 'h3', 'Ce que tu vas apprendre');
    this.el(sheet, 'p', guide[1]);
    this.el(sheet, 'h3', 'Comment se déroule ce niveau ?');
    this.el(sheet, 'p', guide[2]);
    const row = this.el(sheet, 'div', '');
    row.className = 'controls';
    const choose = (mode) => {
      pref.mode = mode;
      pref.seen = [...new Set([...(pref.seen || []), levelIdx])];
      this.onProgressChange();
      backdrop.remove();
      after();
    };
    this.btn(row, 'Suivre l’immersion recommandée', () => choose('auto'), pref.mode !== 'fr');
    this.btn(row, 'Garder les consignes en français', () => choose('fr'), pref.mode === 'fr');
  }

  renderModule() {
    const h = this.courseHost;
    h.replaceChildren();
    const pack = this.pack;
    const isSecret = this.moduleId >= 101;
    const mod = isSecret
      ? pack.secrets.find((s) => s.id === this.moduleId)
      : pack.modules[this.moduleId - 1];

    const levelIdx = isSecret ? 2 : pack.levels.findIndex((l) => l.code === mod.level);
    if (!isSecret && !this.hasSeenLevelGuide(levelIdx)) {
      this.showLevelGuide(levelIdx, false, () => this.renderModule());
      return;
    }

    const rec = this.recordFor(mod.id);
    const immersed = !isSecret && levelIdx >= 2 && !this.isFrenchMode();
    const L = immersed ? pack.immersion : this.rewardsMeta.french60;

    this.btn(h, `‹ ${L.back}`, () => {
      this.screen = isSecret ? 'home' : 'level';
      this.render();
    });

    this.el(h, 'h2', isSecret ? `Parcours secret · ${mod.title}` : `${L.module} ${mod.id} · ${mod.title}`);
    const prog = this.el(h, 'progress', '');
    prog.max = 6;
    prog.value = Object.keys(rec.done).length;
    this.el(h, 'small', `${L.prep} : ${prog.value}/6`);

    if (this.tabIdx < 0) {
      const grid = this.el(h, 'div', '');
      grid.className = 'tabs-grid';
      L.names.forEach((name, idx) => {
        const b = this.btn(grid, `${name}${rec.done[idx] ? ' ✓' : ''}`, () => {
          this.tabIdx = idx;
          this.renderModule();
        });
        b.className = `tab-btn${rec.done[idx] ? ' done' : ''}`;
      });
      return;
    }

    this.btn(h, `‹ ${L.summary}`, () => { this.tabIdx = -1; this.renderModule(); });
    this.el(h, 'h3', L.names[this.tabIdx]);

    const audioControls = (host, text) => {
      const row = this.el(host, 'div', '');
      row.className = 'controls';
      this.btn(row, L.listen, () => speak(text, pack.locale, false, this.state.voices[pack.locale], this.onToast));
      this.btn(row, L.slow, () => speak(text, pack.locale, true, this.state.voices[pack.locale], this.onToast));
    };

    const addField = (host, key, label, area = false) => {
      this.el(host, 'label', label);
      const input = this.el(host, area ? 'textarea' : 'input', '');
      input.value = rec.answers[key] || '';
      input.oninput = () => {
        rec.answers[key] = input.value;
        this.onProgressChange();
      };
      return input;
    };

    const addCheck = (host, key, prompt, expected, targetLang, strict = false) => {
      const f = addField(host, key, prompt);
      const out = this.el(host, 'p', '');
      this.btn(host, L.verify, () => {
        const res = gradeAnswer(f.value, expected, pack, targetLang, strict);
        out.textContent = res.text;
        out.className = res.ok ? 'feedback-ok' : 'feedback-err';
      });
    };

    const s0 = mod.sentences[0];
    const s1 = mod.sentences[1];
    const s2 = mod.sentences[2] || mod.sentences[0];

    if (this.tabIdx === 0) {
      if (mod.id === 1 && pack.writingLessons?.length) {
        const wHint = this.el(h, 'div', '');
        wHint.className = 'card-box controls';
        this.el(wHint, 'span', 'Nouveau en japonais ? Entraîne-toi d’abord aux hiragana, katakana et kanji.');
        this.btn(wHint, '✍ Atelier d’écriture', () => {
          this.writingLessonIdx = 0;
          this.screen = 'writing';
          this.render();
        });
      }
      this.renderGrammarBox(h, mod);
      const voiceSel = createVoiceSelector(pack.locale, this.state.voices[pack.locale], (uri) => {
        this.state.voices[pack.locale] = uri;
        this.onProgressChange();
      });
      h.append(voiceSel);
      this.el(h, 'p', `${s0.target} — ${s0.fr}`);
      audioControls(h, s0.target);
      this.el(h, 'small', 'Situation authentique · langue étudiée');
      this.el(h, 'p', `${s1.target} — ${s1.fr}`);
      audioControls(h, s1.target);
      if (mod.contextNote) {
        this.el(h, 'h4', 'Lexique et usage en contexte');
        this.el(h, 'p', mod.contextNote);
      }
      if (!isSecret && levelIdx >= 3) {
        this.el(h, 'h4', `Approfondissement ${mod.level}`);
        this.el(h, 'p', `${s2.target} — ${s2.fr}`);
        audioControls(h, s2.target);
      }
      if (mod.id === 1) this.renderDomainVocab(h);
    } else if (this.tabIdx === 1) {
      if (mod.contextNote) this.el(h, 'p', mod.contextNote);
      if (mod.id === 1) this.renderDomainVocab(h);
      addCheck(h, 'v1', s0.fr, s0.target, pack.code);
      addCheck(h, 'v2', s1.target, s1.fr, 'fr');
      if (!isSecret && levelIdx >= 1) {
        const [gapQ, gapA] = buildGapPrompt(s0.target, mod.gapWord, pack.script);
        addCheck(h, 'vgap', `${L.gap} ${gapQ}`, gapA, pack.code, true);
      }
    } else if (this.tabIdx === 2) {
      if (mod.contextNote) this.el(h, 'p', mod.contextNote);
      addCheck(h, 'e1', s1.fr, s1.target, pack.code);
      addCheck(h, 'e2', s0.target, s0.fr, 'fr');
      const free = addField(h, 'freeWrite', `Adapte cette situation à ton quotidien : ${s1.target}`, true);
      this.btn(h, 'Analyser ma réponse', () => {
        const r = reviewOpenResponse(free.value, pack.code, s1.target);
        this.onToast(`Score indicatif ${r.score}/15 — ${r.notes[0]}`);
      });
    } else if (this.tabIdx === 3) {
      this.renderGrammarBox(h, mod);
      this.el(h, 'p', `${s0.target} — ${s0.fr}`);
      const [gapQ, gapA] = buildGapPrompt(s0.target, mod.gapWord, pack.script);
      addCheck(h, 'c44', gapQ, gapA, pack.code, true);
    } else if (this.tabIdx === 4) {
      audioControls(h, s1.target);
      addCheck(h, 'l1', 'Traduis la phrase entendue', s1.fr, 'fr');
      if (!isSecret && levelIdx >= 1) {
        addCheck(h, 'dict', L.dict, s1.target, pack.code, true);
      }
    } else if (this.tabIdx === 5) {
      if (mod.nativeContext) {
        this.el(h, 'h4', `${pack.nativeName} · En contexte`);
        this.el(h, 'p', mod.nativeContext);
        audioControls(h, mod.nativeContext);
      }
      audioControls(h, s0.target);
      const oralField = addField(h, 'oral', 'Répète puis adapte la phrase à ta situation.', true);
      attachOralControls(h, oralField, pack.locale);
    } else if (this.tabIdx === 6) {
      this.renderExam(h, mod, rec, levelIdx, immersed);
      return;
    } else if (this.tabIdx === 7) {
      this.renderResults(h, mod, rec, L);
      return;
    }

    if (this.tabIdx < 6) {
      this.btn(h, L.done, () => {
        rec.done[this.tabIdx] = true;
        this.onProgressChange();
        this.tabIdx = -1;
        this.renderModule();
      }, true);
    }
  }

  resolveProfileDomain() {
    const p = this.state.profiles[this.pack.code] || {};
    if (DOMAIN_VOCAB[p.domain]) return p.domain;
    const job = p.job || '';
    if (/data|\bIA\b|intelligence artificielle/i.test(job)) return 'Data et IA';
    if (/cyber|sécurité|info|dev|code|réseau|logiciel/i.test(job)) return 'Informatique et cybersécurité';
    if (/financ|compta|banque|audit/i.test(job)) return 'Finance et comptabilité';
    if (/commerce|vente|market/i.test(job)) return 'Commerce et marketing';
    if (/art|musique|design|créa/i.test(job)) return 'Art et création';
    return p.domain || p.job ? 'Autre' : '';
  }

  renderDomainVocab(host) {
    const domain = this.resolveProfileDomain();
    const rows = DOMAIN_VOCAB[domain]?.[this.pack.code];
    if (!domain || !rows?.length) return;
    const box = this.el(host, 'section', '');
    box.className = 'card-box';
    this.el(box, 'h4', `Vocabulaire de ton métier · ${domain}`);
    for (const [target, fr] of rows) {
      const row = this.el(box, 'div', '');
      row.className = 'conj-row';
      const strong = this.el(row, 'strong', target);
      strong.className = 'domain-target';
      const right = this.el(row, 'div', '');
      right.className = 'controls';
      this.el(right, 'span', fr);
      this.btn(right, '🔊', () => speak(target.replace(/\s*\([^)]*\)/g, ''), this.pack.locale, false, this.state.voices[this.pack.locale], this.onToast));
    }
  }

  renderGrammarBox(host, mod) {
    const box = this.el(host, 'div', '');
    box.className = 'card-box';
    this.el(box, 'h4', 'Sens et utilisation');
    this.el(box, 'p', mod.grammarNote || mod.description || '');
    const ped = mod.pedagogy;
    if (!ped) return;
    if (ped.usage) {
      this.el(box, 'h4', 'Quand utiliser cette construction ?');
      this.el(box, 'p', ped.usage);
    }
    for (const [title, forms] of ped.forms || []) {
      this.el(box, 'h4', title);
      const table = this.el(box, 'div', '');
      table.className = 'conj-table';
      forms.forEach((item, k) => {
        const row = this.el(table, 'div', '');
        row.className = 'conj-row';
        if (Array.isArray(item)) {
          this.el(row, 'strong', item[0]);
          this.el(row, 'span', item[1]);
        } else {
          const pr = this.pack.pronouns?.[k] || '';
          const lb = this.pack.pronounLabels?.[k] || '';
          this.el(row, 'strong', pr ? `${pr} ${item}` : item);
          this.el(row, 'span', lb);
        }
      });
    }
    if (this.pack.grammarMode === 'register_tense' && ped.forms?.length) {
      this.el(box, 'small', 'En japonais, le verbe ne varie pas selon la personne (je, tu, il…), mais selon le registre de politesse (-masu / desu vs neutre), la polarité et le temps.');
    }
  }

  renderExam(h, mod, rec, levelIdx, immersed) {
    const pack = this.pack;
    const E = immersed && levelIdx >= 3 ? pack.exam : this.rewardsMeta.frenchExam60;
    const L = immersed && levelIdx >= 3 ? pack.immersion : this.rewardsMeta.french60;
    const k = rec.examStep || 0;
    const s0 = mod.sentences[0];
    const s1 = mod.sentences[1];
    const s2 = mod.sentences[2] || s0;

    const [gapQ, gapA] = buildGapPrompt(s0.target, mod.gapWord, pack.script);
    const [cloze1Q, cloze1A] = buildClozePrompt(s1.target, pack.script);
    const [cloze2Q, cloze2A] = buildClozePrompt(s2.target, pack.script);
    const advancedExam = levelIdx >= 3 && mod.id < 101;

    this.el(h, 'small', `${E.step} ${k + 1} / 6 · ${E.steps[k]}`);
    const prog = this.el(h, 'progress', '');
    prog.max = 6;
    prog.value = k + 1;

    const keys = ['x1', 'xg', 'x2', 'xw', 'x3', 'xs'];
    const field = (key, label, area = false) => {
      this.el(h, 'label', label);
      const inp = this.el(h, area ? 'textarea' : 'input', '');
      inp.value = rec.answers[key] ?? '';
      inp.oninput = () => { rec.answers[key] = inp.value; this.onProgressChange(); };
      return inp;
    };

    if (k === 0) {
      field('x1', advancedExam ? `${E.lex} ${cloze1Q}` : s0.fr);
    } else if (k === 1) {
      field('xg', `${L.gap} ${gapQ}`);
    } else if (k === 2) {
      if (advancedExam) {
        field('x2', `${E.read} ${cloze2Q}`);
      } else {
        this.el(h, 'p', s1.target);
        field('x2', 'Traduis le texte en français.');
      }
    } else if (k === 3) {
      this.el(h, 'p', s1.target);
      const written = field('xw', advancedExam ? E.write : `Écris deux phrases personnelles sur : ${mod.title}`, true);
      const note = field('mw', E.note);
      note.type = 'number';
      note.min = 0;
      note.max = 15;
      this.btn(h, 'Analyser ma réponse', () => {
        const r = reviewOpenResponse(written.value, pack.code, s0.target);
        this.onToast(`Estimation indicative : ${r.score}/15`);
      });
    } else if (k === 4) {
      const row = this.el(h, 'div', '');
      row.className = 'controls';
      this.btn(row, L.listen, () => speak(s0.target, pack.locale, false, this.state.voices[pack.locale], this.onToast));
      this.btn(row, L.slow, () => speak(s0.target, pack.locale, true, this.state.voices[pack.locale], this.onToast));
      field('x3', advancedExam ? L.dict : 'Traduis la phrase entendue en français.');
    } else if (k === 5) {
      this.el(h, 'p', s1.target);
      const oral = field('xs', advancedExam ? E.speak : 'Répète puis adapte la phrase.', true);
      attachOralControls(h, oral, pack.locale);
      const note = field('ms', E.note);
      note.type = 'number';
      note.min = 0;
      note.max = 15;
    }

    const nav = this.el(h, 'div', '');
    nav.className = 'controls';
    if (k > 0) this.btn(nav, E.prev, () => { rec.examStep = k - 1; this.onProgressChange(); this.renderModule(); });
    this.btn(nav, k < 5 ? E.next : E.finish, () => {
      const a = rec.answers;
      const curVal = String(a[keys[k]] ?? '').trim();
      const noteKey = k === 3 ? 'mw' : k === 5 ? 'ms' : null;
      if (!curVal || (noteKey && (!String(a[noteKey] ?? '').trim() || +a[noteKey] < 0 || +a[noteKey] > 15))) {
        this.onToast(E.missing);
        return;
      }
      if (k < 5) {
        rec.examStep = k + 1;
        this.onProgressChange();
        this.renderModule();
        return;
      }
      const scores = [
        isEquivalent(a.x1, advancedExam ? cloze1A : s0.target, pack, pack.code, advancedExam) ? 20 : 0,
        isEquivalent(a.xg, gapA, pack, pack.code, true) ? 20 : 0,
        isEquivalent(a.x2, advancedExam ? cloze2A : s1.fr, pack, advancedExam ? pack.code : 'fr', advancedExam) ? 20 : 0,
        Number(a.mw),
        isEquivalent(a.x3, advancedExam ? s0.target : s0.fr, pack, advancedExam ? pack.code : 'fr', advancedExam) ? 10 : 0,
        Number(a.ms),
      ];
      rec.scores = scores;
      rec.score = scores.reduce((x, y) => x + y, 0);
      rec.lastPassed = isExamPassed(scores);
      rec.examStep = 0;
      if (rec.lastPassed) this.markModulePassed(mod.id);
      this.onProgressChange();
      this.tabIdx = 7;
      this.renderModule();
    }, true);
  }

  renderResults(h, mod, rec, L) {
    if (rec.score === undefined) {
      this.el(h, 'p', 'Examen non réalisé.');
      return;
    }
    this.el(h, 'h4', `${rec.score}/100 · ${rec.lastPassed ? 'Validé ✓' : 'À revoir'}`);
    const labels = ['Vocabulaire', 'Grammaire', 'Lecture', 'Écrit', 'Écoute', 'Oral'];
    const maxs = [20, 20, 20, 15, 10, 15];
    (rec.scores || []).forEach((s, j) => {
      this.el(h, 'p', `${labels[j]} : ${s}/${maxs[j]}`);
    });
    if (rec.lastPassed && mod.id < this.pack.modules.length) {
      this.btn(h, `Passer au module ${mod.id + 1}`, () => {
        this.moduleId = mod.id + 1;
        this.tabIdx = -1;
        this.renderModule();
      }, true);
    }
  }

  createModal() {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const sheet = document.createElement('div');
    sheet.className = 'modal-sheet';
    backdrop.append(sheet);
    document.body.append(backdrop);
    return [backdrop, sheet];
  }

  field(host, label, obj, key, options) {
    const l = this.el(host, 'label', label);
    const input = document.createElement(options ? 'select' : 'input');
    if (options) {
      for (const o of options) {
        const opt = document.createElement('option');
        opt.value = o;
        opt.textContent = o || 'Non renseigné';
        input.append(opt);
      }
    }
    input.value = obj[key] || '';
    input.oninput = () => { obj[key] = input.value; };
    l.append(input);
  }

  el(host, tag, text) {
    const e = document.createElement(tag);
    if (text !== undefined && text !== '') e.textContent = text;
    host.append(e);
    return e;
  }

  btn(host, text, fn, primary = false) {
    const b = this.el(host, 'button', text);
    b.type = 'button';
    if (primary) b.className = 'primary';
    b.onclick = fn;
    return b;
  }
}
