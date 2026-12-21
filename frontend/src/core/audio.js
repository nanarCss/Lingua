let activeAudio = null;
let activeAudioUrl = null;
let speakTimer = null;

function stopPlayback() {
  if (speakTimer) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
    } catch {
      // Ignore
    }
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

async function playServerTts(text, locale, slow) {
  const lang = locale.slice(0, 2).toLowerCase();
  const url = `/api/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(text)}&slow=${slow ? 'true' : 'false'}&v=2`;
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`TTS serveur indisponible (${res.status})`);
  }
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('audio/')) {
    throw new Error('Réponse audio invalide');
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  activeAudioUrl = objUrl;
  const audio = new Audio(objUrl);
  activeAudio = audio;
  const cleanup = () => {
    if (activeAudioUrl === objUrl) {
      URL.revokeObjectURL(objUrl);
      activeAudioUrl = null;
    }
    if (activeAudio === audio) {
      activeAudio = null;
    }
  };
  audio.onended = cleanup;
  audio.onerror = cleanup;
  await audio.play();
}

function findBrowserVoice(locale, preferredVoiceUri) {
  const voices = window.speechSynthesis?.getVoices() || [];
  const exact = locale.toLowerCase();
  const prefix = exact.slice(0, 2);
  return (
    voices.find((v) => preferredVoiceUri && v.voiceURI === preferredVoiceUri) ||
    voices.find((v) => v.lang.toLowerCase() === exact) ||
    voices.find((v) => v.lang.slice(0, 2).toLowerCase() === prefix) ||
    null
  );
}

function speakWithBrowser(text, locale, slow, preferredVoiceUri, onFailure) {
  if (!window.speechSynthesis) {
    onFailure?.();
    return;
  }
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = locale;
  utter.rate = slow ? 0.68 : 0.95;
  const voice = findBrowserVoice(locale, preferredVoiceUri);
  if (voice) utter.voice = voice;
  utter.onerror = () => onFailure?.();

  // Delay slightly after cancel() to avoid Chromium/Android dropping the utterance.
  speakTimer = setTimeout(() => {
    speakTimer = null;
    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utter);
    } catch {
      onFailure?.();
    }
  }, 50);
}

export async function speak(text, locale, slow = false, preferredVoiceUri = '', onNotice = null) {
  if (!text) return;
  stopPlayback();

  const isJapanese = locale.toLowerCase().startsWith('ja');
  const browserVoice = findBrowserVoice(locale, preferredVoiceUri);

  const tryServerThenBrowser = async () => {
    try {
      await playServerTts(text, locale, slow);
    } catch {
      if (browserVoice && window.speechSynthesis) {
        speakWithBrowser(text, locale, slow, preferredVoiceUri, () => {
          onNotice?.('Synthèse vocale japonaise indisponible sur ce navigateur.');
        });
        return;
      }
      onNotice?.(
        isJapanese
          ? 'Aucune voix japonaise disponible sur ce navigateur (active le serveur Docker ou installe le pack vocal japonais).'
          : `Synthèse vocale indisponible pour ${locale} sur ce navigateur.`
      );
    }
  };

  if (isJapanese && (!preferredVoiceUri || preferredVoiceUri === 'server')) {
    await tryServerThenBrowser();
    return;
  }

  if (!window.speechSynthesis || (!browserVoice && isJapanese)) {
    await tryServerThenBrowser();
    return;
  }

  speakWithBrowser(text, locale, slow, preferredVoiceUri, () => {
    if (isJapanese) {
      tryServerThenBrowser();
    } else {
      onNotice?.(`Synthèse vocale indisponible pour ${locale} sur ce navigateur.`);
    }
  });
}

export function createVoiceSelector(locale, selectedUri, onChange) {
  const wrap = document.createElement('div');
  const select = document.createElement('select');
  const note = document.createElement('small');
  note.className = 'muted';

  const prefix = locale.slice(0, 2).toLowerCase();
  const isJapanese = prefix === 'ja';

  const populate = () => {
    const prev = select.value || selectedUri || '';
    select.replaceChildren();
    select.add(new Option('Voix automatique', ''));
    if (isJapanese) {
      select.add(new Option('Voix japonaise intégrée (serveur)', 'server'));
    }
    const voices = (window.speechSynthesis?.getVoices() || []).filter(
      (v) => v.lang.slice(0, 2).toLowerCase() === prefix
    );
    for (const v of voices) {
      select.add(new Option(`${v.name} · ${v.lang}`, v.voiceURI));
    }
    if ([...select.options].some((o) => o.value === prev)) {
      select.value = prev;
    } else {
      select.value = '';
    }
    if (isJapanese && voices.length === 0) {
      note.textContent = 'Aucune voix japonaise détectée sur cet appareil · bascule automatique sur l’audio du serveur.';
    } else if (voices.length === 0) {
      note.textContent = 'Voix locales en cours de détection ou absentes sur cet appareil.';
    } else {
      note.textContent = `${voices.length} voix navigateur détectée(s) pour ${locale}.`;
    }
  };

  populate();
  select.onchange = () => onChange(select.value);

  if (window.speechSynthesis?.addEventListener) {
    const onVoices = () => {
      if (!select.isConnected) {
        window.speechSynthesis.removeEventListener('voiceschanged', onVoices);
        return;
      }
      populate();
    };
    window.speechSynthesis.addEventListener('voiceschanged', onVoices);
  }

  wrap.append(select, note);
  return wrap;
}

export function attachOralControls(host, field, locale) {
  const status = document.createElement('p');
  status.className = 'muted';
  status.setAttribute('role', 'status');

  const player = document.createElement('audio');
  player.controls = true;
  player.hidden = true;

  let recognition = null;
  let mediaRecorder = null;
  let stream = null;
  let audioUrl = null;

  const talkBtn = document.createElement('button');
  talkBtn.type = 'button';
  talkBtn.textContent = '🎙 Parler';

  const recordBtn = document.createElement('button');
  recordBtn.type = 'button';
  recordBtn.textContent = 'Enregistrer ma voix';

  const canMic = window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
  if (!canMic) {
    status.textContent =
      'Micro indisponible en HTTP : passe par HTTPS (Nginx Proxy Manager) ou localhost pour utiliser le microphone.';
    talkBtn.disabled = true;
    recordBtn.disabled = true;
  } else {
    status.textContent = 'Autorise le microphone pour parler ou enregistrer ta voix.';
  }

  talkBtn.onclick = () => {
    if (!canMic) return;
    if (recognition) {
      recognition.stop();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      status.textContent = 'Dictée vocale non supportée sur ce navigateur : utilise Enregistrer ma voix.';
      return;
    }
    try {
      const rec = new SpeechRec();
      recognition = rec;
      rec.lang = locale;
      rec.onstart = () => {
        talkBtn.textContent = 'Arrêter';
        status.textContent = 'Micro actif…';
      };
      rec.onresult = (e) => {
        field.value = e.results[0][0].transcript;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        status.textContent = 'Réponse transcrite.';
      };
      rec.onerror = (e) => {
        status.textContent = `Micro : ${e.error} · utilise l’enregistrement si besoin.`;
      };
      rec.onend = () => {
        recognition = null;
        talkBtn.textContent = '🎙 Parler';
      };
      rec.start();
    } catch (err) {
      recognition = null;
      status.textContent = `Micro inaccessible : ${err.message}`;
    }
  };

  recordBtn.onclick = async () => {
    if (!canMic) return;
    if (mediaRecorder?.state === 'recording') {
      mediaRecorder.stop();
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
      mediaRecorder.onstop = () => {
        stream?.getTracks().forEach((t) => t.stop());
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        audioUrl = URL.createObjectURL(new Blob(chunks, { type: mediaRecorder.mimeType }));
        player.src = audioUrl;
        player.hidden = false;
        status.textContent = 'Réécoute disponible sur cet écran uniquement.';
        recordBtn.textContent = 'Enregistrer ma voix';
      };
      mediaRecorder.start();
      recordBtn.textContent = 'Arrêter l’enregistrement';
      status.textContent = 'Enregistrement en cours…';
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      status.textContent = 'Enregistrement indisponible : vérifie les permissions micro.';
    }
  };

  const row = document.createElement('div');
  row.className = 'controls';
  row.append(talkBtn, recordBtn);
  host.append(row, status, player);
}
