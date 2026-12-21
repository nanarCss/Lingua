export function cleanText(value) {
  return String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function stripAccents(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function toHiragana(value) {
  return String(value || '').replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

export function romajiToHiragana(value) {
  const t = String(value || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[’'`]/g, '')
    .replace(/ō/g, 'ou')
    .replace(/ū/g, 'uu')
    .replace(/ā/g, 'aa')
    .replace(/ī/g, 'ii')
    .replace(/ē/g, 'ei')
    .replace(/[^a-z]+/g, '');
  if (!t) return '';
  const tbl = {
    kya:'きゃ',kyu:'きゅ',kyo:'きょ',sha:'しゃ',shu:'しゅ',sho:'しょ',cha:'ちゃ',chu:'ちゅ',cho:'ちょ',
    nya:'にゃ',nyu:'にゅ',nyo:'にょ',hya:'ひゃ',hyu:'ひゅ',hyo:'ひょ',mya:'みゃ',myu:'みゅ',myo:'みょ',
    rya:'りゃ',ryu:'りゅ',ryo:'りょ',gya:'ぎゃ',gyu:'ぎゅ',gyo:'ぎょ',ja:'じゃ',ju:'じゅ',jo:'じょ',
    jya:'じゃ',jyu:'じゅ',jyo:'じょ',bya:'びゃ',byu:'びゅ',byo:'びょ',pya:'ぴゃ',pyu:'ぴゅ',pyo:'ぴょ',
    tsu:'つ',chi:'ち',shi:'し',fu:'ふ',
    ka:'か',ki:'き',ku:'く',ke:'け',ko:'こ',sa:'さ',si:'し',su:'す',se:'せ',so:'そ',
    ta:'た',ti:'ち',tu:'つ',te:'て',to:'と',na:'な',ni:'に',nu:'ぬ',ne:'ね',no:'の',
    ha:'は',hi:'ひ',hu:'ふ',he:'へ',ho:'ほ',ma:'ま',mi:'み',mu:'む',me:'め',mo:'も',
    ya:'や',yu:'ゆ',yo:'よ',ra:'ら',ri:'り',ru:'る',re:'れ',ro:'ろ',wa:'わ',wi:'ゐ',we:'ゑ',wo:'を',
    ga:'が',gi:'ぎ',gu:'ぐ',ge:'げ',go:'ご',za:'ざ',ji:'じ',zi:'じ',zu:'ず',ze:'ぜ',zo:'ぞ',
    da:'だ',di:'ぢ',du:'づ',de:'で',do:'ど',ba:'ば',bi:'び',bu:'ぶ',be:'べ',bo:'ぼ',
    pa:'ぱ',pi:'ぴ',pu:'ぷ',pe:'ぺ',po:'ぽ',a:'あ',i:'い',u:'う',e:'え',o:'お',
  };
  let out = '';
  let i = 0;
  while (i < t.length) {
    if (t[i] === 'n' && (i + 1 === t.length || !'aiueoy'.includes(t[i + 1]))) {
      out += 'ん';
      i++;
      continue;
    }
    if (i + 1 < t.length && t[i] === t[i + 1] && 'kstcpbdgzjmr'.includes(t[i])) {
      out += 'っ';
      i++;
      continue;
    }
    let hit = false;
    for (const len of [3, 2, 1]) {
      const sub = t.slice(i, i + len);
      if (tbl[sub]) {
        out += tbl[sub];
        i += len;
        hit = true;
        break;
      }
    }
    if (!hit) {
      out += t[i];
      i++;
    }
  }
  return out;
}

function canonicalize(value, synonyms, script) {
  if (script === 'cjk') {
    let t = cleanText(value).replace(/\s+/g, '');
    for (const group of synonyms) {
      const g0 = cleanText(group[0]).replace(/\s+/g, '');
      for (const word of [...group].sort((a, b) => b.length - a.length)) {
        const w = cleanText(word).replace(/\s+/g, '');
        if (w) t = t.split(w).join(g0);
      }
    }
    return t;
  }
  let t = ' ' + cleanText(value) + ' ';
  for (const group of synonyms) {
    for (const word of [...group].sort((a, b) => b.length - a.length)) {
      const w = ' ' + cleanText(word) + ' ';
      t = t.split(w).join(' ' + cleanText(group[0]) + ' ');
    }
  }
  return t.trim();
}

export function isEquivalent(answer, expected, pack, targetLangCode, strict = false) {
  const a = cleanText(answer);
  const b = cleanText(expected);
  if (!a || !b) return false;
  if (a === b) return true;

  const isJa = targetLangCode === 'ja';
  const grading = pack?.grading || {};
  const synonyms = targetLangCode === 'fr'
    ? (pack?.frenchSynonyms || [])
    : [...(grading.synonyms || []), ...(grading.extraSynonyms || [])];

  if (isJa) {
    const aj = a.replace(/\s+/g, '');
    const bj = b.replace(/\s+/g, '');
    if (aj === bj) return true;
    const readB = grading.readings?.[bj];
    if (readB) {
      const ka = toHiragana(aj);
      const kb = toHiragana(readB);
      if (ka === kb) return true;
      if (!strict && /^[a-z0-9\s'’`\u0100-\u017f-]+$/i.test(String(answer || ''))) {
        const nk = (s) =>
          s.replace(/ー/g, '')
            .replace(/は/g, 'わ')
            .replace(/へ/g, 'え')
            .replace(/を/g, 'お')
            .replace(/おう|おお/g, 'お')
            .replace(/えい|ええ/g, 'え')
            .replace(/うう/g, 'う')
            .replace(/ああ/g, 'あ')
            .replace(/いい/g, 'い');
        if (nk(romajiToHiragana(answer)) === nk(kb)) return true;
      }
    }
    if (strict) return false;
    const x = canonicalize(aj, synonyms, 'cjk');
    const y = canonicalize(bj, synonyms, 'cjk');
    if (x === y) return true;
    const drop = /^(?:私は|僕は|私たちは|わたしは|ぼくは|わたしたちは)/;
    return x.replace(drop, '') === y.replace(drop, '');
  }

  if (strict) return false;
  const x = canonicalize(a, synonyms, 'latin');
  const y = canonicalize(b, synonyms, 'latin');
  if (x === y) return true;

  if (targetLangCode === 'pt' || targetLangCode === 'es') {
    const pron = targetLangCode === 'pt' ? /^(eu|nós) / : /^(yo|nosotros|nosotras) /;
    if (!(pron.test(x) && pron.test(y)) && x.replace(pron, '') === y.replace(pron, '')) {
      return true;
    }
  }
  return false;
}

export function gradeAnswer(answer, expected, pack, targetLangCode, strict = false) {
  const ok = isEquivalent(answer, expected, pack, targetLangCode, strict);
  const a = cleanText(answer);
  const b = cleanText(expected);
  const notes = (pack?.grading?.nuances || [])
    .filter(([words]) => words.split('|').some((w) => ` ${a} ${b} `.includes(` ${w} `)))
    .map((x) => x[1]);

  let message;
  if (ok) {
    message = a === b || (targetLangCode === 'ja' && a.replace(/\s+/g, '') === b.replace(/\s+/g, ''))
      ? 'Correct !'
      : `Variante acceptée. Exemple : ${expected}`;
  } else if (!a) {
    message = `Réponse manquante. Exemple : ${expected}`;
  } else if (targetLangCode !== 'ja' && stripAccents(answer) === stripAccents(expected)) {
    message = `Attention aux accents. Réponse : ${expected}`;
  } else if (strict) {
    message = `Forme ciblée attendue : ${expected}`;
  } else {
    message = `Variante non reconnue automatiquement. Exemple : ${expected}`;
  }
  return { ok, text: notes.length ? `${message} ${notes.join(' ')}` : message };
}

export function buildGapPrompt(sentence, gapWord, script) {
  if (!gapWord) return [sentence, ''];
  const pos = script === 'cjk'
    ? sentence.indexOf(gapWord)
    : sentence.search(new RegExp(`(?<![\\p{L}\\p{N}])${gapWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu'));
  if (pos < 0) return [sentence, gapWord];
  return [sentence.slice(0, pos) + '___' + sentence.slice(pos + gapWord.length), gapWord];
}

export function buildClozePrompt(sentence, script) {
  if (script === 'cjk' || /[\u3040-\u30ff\u4e00-\u9faf]/.test(sentence)) {
    const segs = typeof Intl !== 'undefined' && Intl.Segmenter
      ? [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(sentence)].filter((s) => s.isWordLike && s.segment.length >= 2)
      : [];
    const cands = segs.length
      ? segs.map((s) => ({ 0: s.segment, index: s.index }))
      : [...sentence.matchAll(/[\u4e00-\u9faf\u30a0-\u30ff]{2,}|[\u3040-\u309f]{3,}/g)];
    if (cands.length) {
      const pref = cands.filter((c) => /[\u4e00-\u9faf\u30a0-\u30ff]/.test(c[0]));
      const pool = pref.length ? pref : cands;
      const w = pool.reduce((a, b) => (b[0].length > a[0].length ? b : a), pool[0]);
      return [sentence.slice(0, w.index) + '____' + sentence.slice(w.index + w[0].length), w[0]];
    }
  }
  const words = [...sentence.matchAll(/\p{L}[\p{L}\p{M}’'-]*/gu)];
  const w = words.reduce((a, b) => (b[0].length > a[0].length ? b : a), words[0]);
  return [sentence.slice(0, w.index) + '____' + sentence.slice(w.index + w[0].length), w[0]];
}

export function reviewOpenResponse(text, code, model = '') {
  const t = String(text || '').trim();
  if (!t) return { score: 0, notes: ['Réponse absente.'] };
  const sentences = t.split(/[.!?。！？\n]+/).filter((x) => x.trim()).length;
  const notes = [];
  if (code === 'ja') {
    const chars = cleanText(t).replace(/\s+/g, '').length;
    notes.push(chars < 12 ? 'Réponse courte : développe davantage ta phrase.' : 'Réponse développée : vérifie les particules et le registre.');
    if (/(?:です|ます)/.test(t) && /(?:だ[。\s]|である)/.test(t)) {
      notes.push('Évite de mélanger registre poli (です・ます) et neutre (だ・である).');
    }
    if (model) notes.push(`Exemple de référence : ${model}`);
    return { score: Math.min(15, (chars >= 12 ? 8 : 4) + (sentences >= 2 ? 2 : 0)), notes };
  }
  const words = cleanText(t).split(' ').filter(Boolean).length;
  notes.push(words < 4 ? 'Réponse courte : développe davantage.' : 'Réponse développée : vérifie le sens et les accords.');
  if (model) notes.push(`Exemple de référence : ${model}`);
  return { score: Math.min(15, (words >= 4 ? 8 : 4) + (sentences >= 2 ? 2 : 0)), notes };
}

export function isExamPassed(scores) {
  const mins = [12, 15, 12, 9, 6, 9];
  const maxs = [20, 20, 20, 15, 10, 15];
  return (
    scores.length === 6 &&
    scores.every((v, j) => Number.isFinite(v) && v >= mins[j] && v <= maxs[j]) &&
    scores.reduce((a, b) => a + b, 0) >= 80
  );
}
