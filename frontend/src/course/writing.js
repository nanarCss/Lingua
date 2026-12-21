import { speak } from '../core/audio.js';

/**
 * Return or initialize the writing progress store for a language pack.
 */
export function ensureWritingState(langProgress) {
  const w = (langProgress.writing ??= { doneLessons: {}, practicedChars: {} });
  w.doneLessons ??= {};
  w.practicedChars ??= {};
  return w;
}

/**
 * Count total practiced characters and completed lessons for a pack.
 */
export function getWritingSummary(pack, langProgress) {
  const lessons = pack.writingLessons || [];
  const w = ensureWritingState(langProgress);
  let totalChars = 0;
  let practicedChars = 0;
  for (const lesson of lessons) {
    for (const item of lesson.chars || []) {
      totalChars++;
      if (w.practicedChars[item.char]) practicedChars++;
    }
  }
  const doneLessons = lessons.filter((l) => !!w.doneLessons[l.id]).length;
  return {
    totalLessons: lessons.length,
    doneLessons,
    totalChars,
    practicedChars,
  };
}

function createEl(host, tag, text = '', className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== '') node.textContent = text;
  host.append(node);
  return node;
}

function createBtn(host, label, onClick, { primary = false, className = '' } = {}) {
  const btn = createEl(host, 'button', label, className);
  btn.type = 'button';
  if (primary) btn.classList.add('primary');
  btn.onclick = onClick;
  return btn;
}

/**
 * Build an interactive calligraphy pad with 4-quadrant guide lines,
 * toggleable watermark character, undo, clear, and pressure/velocity smoothing.
 */
function createCalligraphyPad(charText, { onStrokeChange }) {
  const wrap = document.createElement('div');
  wrap.className = 'writing-pad-wrap';

  const canvas = document.createElement('canvas');
  canvas.className = 'writing-pad';
  canvas.setAttribute('aria-label', `Zone de tracé pour ${charText}`);
  wrap.append(canvas);

  const strokes = [];
  let activeStroke = null;
  let showGuide = true;

  const sizePad = () => {
    const cssSize = Math.min(300, Math.max(220, wrap.clientWidth || 280));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    canvas.style.width = `${cssSize}px`;
    canvas.style.height = `${cssSize}px`;
    return { size: cssSize, dpr };
  };

  const redraw = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { size, dpr } = sizePad();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const styles = getComputedStyle(document.documentElement);
    const borderColor = styles.getPropertyValue('--border-strong').trim() || '#cbd5e1';
    const inkColor = styles.getPropertyValue('--ink').trim() || '#0f172a';
    const isDark = document.documentElement.dataset.theme === 'dark';

    // Genkoyoshi dashed center cross & diagonals
    ctx.save();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(size / 2, 8);
    ctx.lineTo(size / 2, size - 8);
    ctx.moveTo(8, size / 2);
    ctx.lineTo(size - 8, size / 2);
    ctx.stroke();

    ctx.globalAlpha = 0.45;
    ctx.setLineDash([3, 7]);
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(size - 10, size - 10);
    ctx.moveTo(size - 10, 10);
    ctx.lineTo(10, size - 10);
    ctx.stroke();
    ctx.restore();

    if (showGuide) {
      ctx.save();
      ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.12)';
      ctx.font = `500 ${Math.round(size * 0.68)}px "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", "Noto Sans JP", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(charText, size / 2, size / 2 + size * 0.03);
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = inkColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const baseWidth = Math.max(8, size * 0.036);
    for (const stroke of strokes) {
      if (!stroke.length) continue;
      if (stroke.length === 1) {
        ctx.fillStyle = inkColor;
        ctx.beginPath();
        ctx.arc(stroke[0].x * size, stroke[0].y * size, baseWidth * 0.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.lineWidth = baseWidth;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x * size, stroke[0].y * size);
      for (let i = 1; i < stroke.length; i++) {
        const prev = stroke[i - 1];
        const cur = stroke[i];
        const midX = ((prev.x + cur.x) * 0.5) * size;
        const midY = ((prev.y + cur.y) * 0.5) * size;
        ctx.quadraticCurveTo(prev.x * size, prev.y * size, midX, midY);
      }
      const last = stroke[stroke.length - 1];
      ctx.lineTo(last.x * size, last.y * size);
      ctx.stroke();
    }
    ctx.restore();
  };

  const toNormPoint = (evt) => {
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (evt.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.min(1, Math.max(0, (evt.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  canvas.addEventListener('pointerdown', (evt) => {
    evt.preventDefault();
    try {
      canvas.setPointerCapture(evt.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
    activeStroke = [toNormPoint(evt)];
    strokes.push(activeStroke);
    redraw();
    onStrokeChange?.(strokes.length);
  });

  canvas.addEventListener('pointermove', (evt) => {
    if (!activeStroke) return;
    evt.preventDefault();
    const pt = toNormPoint(evt);
    const prev = activeStroke[activeStroke.length - 1];
    if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.008) return;
    activeStroke.push(pt);
    redraw();
  });

  const endStroke = () => {
    activeStroke = null;
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  const toolbar = createEl(wrap, 'div', '', 'controls writing-pad-tools');
  const guideBtn = createBtn(toolbar, 'Modèle : affiché', () => {
    showGuide = !showGuide;
    guideBtn.textContent = showGuide ? 'Modèle : affiché' : 'Modèle : masqué';
    redraw();
  });
  createBtn(toolbar, 'Annuler trait', () => {
    if (!strokes.length) return;
    strokes.pop();
    redraw();
    onStrokeChange?.(strokes.length);
  });
  createBtn(toolbar, 'Effacer', () => {
    strokes.length = 0;
    redraw();
    onStrokeChange?.(0);
  });

  // Render on next animation frame once container width is laid out
  requestAnimationFrame(redraw);

  const themeObserver = new MutationObserver(() => {
    if (!canvas.isConnected) {
      themeObserver.disconnect();
      return;
    }
    redraw();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  return {
    element: wrap,
    getStrokeCount: () => strokes.length,
    redraw,
  };
}

/**
 * Render the writing studio home (list of all Japanese writing lessons).
 */
export function renderWritingHome({ host, pack, langProgress, onBack, onOpenLesson }) {
  host.replaceChildren();
  const lessons = pack.writingLessons || [];
  const summary = getWritingSummary(pack, langProgress);
  const wState = ensureWritingState(langProgress);

  createBtn(host, '‹ Formation', onBack);
  createEl(host, 'h2', `${pack.flag} Atelier d’écriture · かな・漢字`);
  createEl(
    host,
    'p',
    `${summary.doneLessons} / ${summary.totalLessons} leçons validées · ${summary.practicedChars} / ${summary.totalChars} caractères tracés`
  );
  const prog = createEl(host, 'progress', '');
  prog.max = Math.max(1, summary.totalChars);
  prog.value = summary.practicedChars;

  const stack = createEl(host, 'div', '', 'stack');
  lessons.forEach((lesson, idx) => {
    const practiced = (lesson.chars || []).filter((c) => !!wState.practicedChars[c.char]).length;
    const total = (lesson.chars || []).length;
    const done = !!wState.doneLessons[lesson.id];

    const card = createEl(stack, 'button', '', `writing-lesson-card${done ? ' done' : ''}`);
    card.type = 'button';
    card.onclick = () => onOpenLesson(idx);

    const top = createEl(card, 'div', '', 'writing-lesson-top');
    createEl(top, 'span', lesson.script, 'badge badge-admin');
    createEl(top, 'small', done ? '✓ Validée' : `${practiced}/${total} tracés`, 'muted');
    createEl(card, 'strong', lesson.title);
    createEl(card, 'small', lesson.subtitle, 'writing-kana-preview');
  });
}

/**
 * Render an interactive writing lesson with character cards, stroke pad, audio, and mini-quiz.
 */
export function renderWritingLesson({
  host,
  pack,
  lessonIdx,
  voiceUri,
  langProgress,
  onProgressChange,
  onToast,
  onAwardXp,
  onBackToList,
  onNextLesson,
}) {
  const lessons = pack.writingLessons || [];
  const lesson = lessons[lessonIdx];
  if (!lesson) {
    onBackToList();
    return;
  }

  const wState = ensureWritingState(langProgress);
  const chars = lesson.chars || [];
  let charIdx = Math.max(0, chars.findIndex((c) => !wState.practicedChars[c.char]));
  const quizAnswers = {};

  const draw = () => {
    host.replaceChildren();
    const cur = chars[charIdx] || chars[0];
    const spokenChar = cur.char === 'っ' || cur.char === 'ー' ? cur.word : cur.char;

    createBtn(host, '‹ Leçons d’écriture', onBackToList);
    createEl(host, 'h2', lesson.title);
    const ruleBox = createEl(host, 'div', '', 'card-box');
    createEl(ruleBox, 'small', `${lesson.script.toUpperCase()} · MÉTHODE`);
    createEl(ruleBox, 'p', lesson.rule);

    // Character selector grid
    const grid = createEl(host, 'div', '', 'writing-chars-grid');
    chars.forEach((item, idx) => {
      const done = !!wState.practicedChars[item.char];
      const tile = createEl(
        grid,
        'button',
        '',
        `writing-char-tile${idx === charIdx ? ' active' : ''}${done ? ' done' : ''}`
      );
      tile.type = 'button';
      createEl(tile, 'strong', item.char);
      createEl(tile, 'small', item.romaji.split('·')[0].trim());
      if (done) createEl(tile, 'span', '✓', 'writing-char-tick');
      tile.onclick = () => {
        charIdx = idx;
        draw();
      };
    });

    // Studio split: Pad + Guide
    const studio = createEl(host, 'div', '', 'writing-studio card-box');
    let userStrokes = 0;
    const padHost = createEl(studio, 'div', '', 'writing-pad-col');
    const strokeStatus = createEl(
      padHost,
      'small',
      `Modèle : ${cur.strokes} ${cur.strokes > 1 ? 'traits' : 'trait'} · Trace au doigt ou à la souris`,
      'muted'
    );
    const pad = createCalligraphyPad(cur.char, {
      onStrokeChange: (count) => {
        userStrokes = count;
        strokeStatus.textContent = count
          ? `Traits tracés : ${count} (modèle : ${cur.strokes})`
          : `Modèle : ${cur.strokes} ${cur.strokes > 1 ? 'traits' : 'trait'} · Trace au doigt ou à la souris`;
      },
    });
    padHost.prepend(pad.element);

    createBtn(
      padHost,
      wState.practicedChars[cur.char] ? 'Tracé validé ✓ (retracer)' : 'Valider ce tracé ✓',
      () => {
        if (userStrokes === 0 && !wState.practicedChars[cur.char]) {
          onToast('Trace d’abord le caractère sur l’ardoise avant de valider.');
          return;
        }
        wState.practicedChars[cur.char] = true;
        onProgressChange();
        const nextUnpracticed = chars.findIndex((c, i) => i > charIdx && !wState.practicedChars[c.char]);
        if (nextUnpracticed >= 0) {
          charIdx = nextUnpracticed;
          onToast(`${cur.char} (${cur.romaji}) validé ✓`);
          draw();
        } else {
          onToast(`${cur.char} validé ✓ · Tous les caractères de cette leçon sont tracés !`);
          draw();
        }
      },
      { primary: true }
    );

    const info = createEl(studio, 'div', '', 'writing-info-col');
    const heroRow = createEl(info, 'div', '', 'writing-hero-row');
    createEl(heroRow, 'div', cur.char, 'writing-specimen');
    const meta = createEl(heroRow, 'div', '', 'writing-specimen-meta');
    createEl(meta, 'strong', cur.romaji);
    createEl(meta, 'small', `${cur.strokes} ${cur.strokes > 1 ? 'traits' : 'trait'}`, 'badge badge-admin');

    const audioRow = createEl(info, 'div', '', 'controls');
    createBtn(audioRow, '🔊 Écouter', () => speak(spokenChar, pack.locale, false, voiceUri, onToast));
    createBtn(audioRow, '🐢 Lentement', () => speak(spokenChar, pack.locale, true, voiceUri, onToast));

    createEl(info, 'h4', 'Ordre et sens des traits');
    createEl(info, 'p', cur.tip);

    const exBox = createEl(info, 'div', '', 'writing-example-box');
    createEl(exBox, 'small', 'EXEMPLE EN CONTEXTE');
    createEl(exBox, 'p', `${cur.word} (${cur.wordRomaji}) — ${cur.wordFr}`);
    createBtn(exBox, '🔊 Écouter le mot', () => speak(cur.word, pack.locale, false, voiceUri, onToast));

    // Mini recognition quiz
    const quizList = lesson.quiz || [];
    if (quizList.length) {
      const qBox = createEl(host, 'div', '', 'card-box');
      createEl(qBox, 'h4', 'Mini-quiz de reconnaissance');
      quizList.forEach((q, qIdx) => {
        const block = createEl(qBox, 'div', '', 'writing-quiz-item');
        createEl(block, 'p', `${qIdx + 1}. ${q.prompt}`);
        const optRow = createEl(block, 'div', '', 'controls');
        const feedback = createEl(block, 'p', '', quizAnswers[qIdx] !== undefined ? (quizAnswers[qIdx] === q.answer ? 'feedback-ok' : 'feedback-err') : '');
        if (quizAnswers[qIdx] !== undefined) {
          feedback.textContent =
            quizAnswers[qIdx] === q.answer
              ? '✓ Exact !'
              : `✕ Réponse attendue : ${q.options[q.answer]}`;
        }
        q.options.forEach((opt, oIdx) => {
          const b = createBtn(optRow, opt, () => {
            quizAnswers[qIdx] = oIdx;
            draw();
          });
          if (quizAnswers[qIdx] === oIdx) {
            b.classList.add(oIdx === q.answer ? 'primary' : 'active');
          }
        });
      });
    }

    const doneLesson = !!wState.doneLessons[lesson.id];
    const navRow = createEl(host, 'div', '', 'controls');
    createBtn(
      navRow,
      doneLesson ? 'Leçon validée ✓' : 'Valider cette leçon d’écriture ✓ (+30 XP)',
      () => {
        const firstTime = !wState.doneLessons[lesson.id];
        wState.doneLessons[lesson.id] = true;
        if (firstTime) {
          onAwardXp?.(30);
          onToast(`${lesson.title} validée · +30 XP`);
        } else {
          onToast(`${lesson.title} déjà validée ✓`);
        }
        onProgressChange();
        draw();
      },
      { primary: !doneLesson }
    );
    if (lessonIdx + 1 < lessons.length) {
      createBtn(navRow, 'Leçon suivante ›', () => onNextLesson(lessonIdx + 1));
    }
  };

  draw();
}
