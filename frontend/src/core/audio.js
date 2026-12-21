export function speak(text, locale, slow = false, preferredVoiceUri = '') {
  if (!window.speechSynthesis || !text) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = locale;
  utter.rate = slow ? 0.65 : 0.95;
  const voices = window.speechSynthesis.getVoices();
  const voice =
    voices.find((v) => preferredVoiceUri && v.voiceURI === preferredVoiceUri) ||
    voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
    voices.find((v) => v.lang.slice(0, 2).toLowerCase() === locale.slice(0, 2).toLowerCase());
  if (voice) utter.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

export function createVoiceSelector(locale, selectedUri, onChange) {
  const select = document.createElement('select');
  select.add(new Option('Voix automatique', ''));
  const prefix = locale.slice(0, 2).toLowerCase();
  const voices = (window.speechSynthesis?.getVoices() || []).filter(
    (v) => v.lang.slice(0, 2).toLowerCase() === prefix
  );
  for (const v of voices) {
    select.add(new Option(`${v.name} · ${v.lang}`, v.voiceURI));
  }
  select.value = selectedUri || '';
  select.onchange = () => onChange(select.value);
  return select;
}

export function attachOralControls(host, field, locale) {
  const status = document.createElement('p');
  status.className = 'muted';
  status.setAttribute('role', 'status');
  status.textContent = 'Autorise le microphone pour parler ou enregistrer ta voix.';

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
  talkBtn.onclick = () => {
    if (recognition) {
      recognition.stop();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      status.textContent = 'Transcription indisponible : utilise Enregistrer ma voix.';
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

  const recordBtn = document.createElement('button');
  recordBtn.type = 'button';
  recordBtn.textContent = 'Enregistrer ma voix';
  recordBtn.onclick = async () => {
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
