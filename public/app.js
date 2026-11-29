const sessionId = 'fq-' + Math.random().toString(36).slice(2, 10);
const LANG = 'en-IN';
let state = 'idle';
let soundEnabled = true;
let speechEndTime = null;
let lastPdfUrl = null;
let lastQuoteRecord = null;
let sellerNameLoaded = 'FlowQuote';
let whisperReady = false;
let recognition = null;
let mediaRecorder = null;
let audioChunks = [];
let silenceTimer = null;
let liveBuffer = '';
let activeTurnId = 0;
let submittedTurnId = 0;
let isSubmitting = false;
let spacebarHeld = false;
let releaseTimer = null;
let activeView = 'studio';
let catalogItemsCache = [];
let historyCache = [];

const DEFAULT_TEMPLATES = [
  { id: 'classic', name: 'Classic Navy', description: 'Traditional B2B letterhead with deep navy table header.', accent: '#1e3a8a' },
  { id: 'modern', name: 'Modern Emerald', description: 'Full-width emerald header banner with clean shaded summary.', accent: '#0f766e' },
  { id: 'minimal', name: 'Minimal Monochrome', description: 'High-contrast executive layout with crisp hairline rules.', accent: '#18181b' },
  { id: 'amber', name: 'Industrial Amber', description: 'Bold left accent stripe & warm hardware counter styling.', accent: '#b45309' },
  { id: 'crimson', name: 'Corporate Crimson', description: 'Structured boxed header with crimson highlights.', accent: '#9f1239' },
];

const DEFAULT_STATES = [
  { code: '33', name: 'Tamil Nadu' },
  { code: '29', name: 'Karnataka' },
  { code: '32', name: 'Kerala' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '36', name: 'Telangana' },
  { code: '27', name: 'Maharashtra' },
  { code: '24', name: 'Gujarat' },
  { code: '07', name: 'Delhi' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
];

let currentSettings = { templateId: 'classic', validityDays: 15 };
let availableTemplates = [...DEFAULT_TEMPLATES];
let availableStates = [...DEFAULT_STATES];

// --- NATURAL FEMININE VOICE ENGINE ---
let availableVoices = [];
let selectedVoiceName = localStorage.getItem('fq_voice') || '';
let voiceRate = Number(localStorage.getItem('fq_rate') || '1.0');

const FEMININE_PRIORITY = [
  /microsoft\s+neerja\s+online/i,
  /microsoft\s+aria\s+online/i,
  /microsoft\s+jenny\s+online/i,
  /microsoft\s+sonia\s+online/i,
  /microsoft\s+ava\s+online/i,
  /microsoft\s+neerja/i,
  /google\s+uk\s+english\s+female/i,
  /google\s+us\s+english/i,
  /samantha/i,
  /veena/i,
  /karen/i,
  /tessa/i,
  /moira/i,
  /microsoft\s+zira/i,
  /female|woman|natural/i,
];

function scoreVoice(v) {
  const name = v.name || '';
  const lang = (v.lang || '').toLowerCase();
  if (!lang.startsWith('en')) return -1;
  let score = lang === 'en-in' ? 20 : 10;
  for (let i = 0; i < FEMININE_PRIORITY.length; i++) {
    if (FEMININE_PRIORITY[i].test(name)) {
      score += (FEMININE_PRIORITY.length - i) * 15;
      break;
    }
  }
  if (/online|natural|neural/i.test(name)) score += 30;
  if (/\bmale\b|david|mark|ravi|george|prabhat|guy/i.test(name)) score -= 50;
  return score;
}

function cleanVoiceLabel(v) {
  let label = (v.name || 'Voice')
    .replace(/^Microsoft\s+/i, '')
    .replace(/^Google\s+/i, '')
    .replace(/\s+Online\s*\(Natural\)/i, '')
    .replace(/\s+Desktop/i, '')
    .replace(/\s*-\s*English.*$/i, '')
    .trim();
  const lang = (v.lang || '').toUpperCase();
  const accent =
    lang === 'EN-IN' ? 'Indian English' :
    lang === 'EN-GB' ? 'British English' :
    lang === 'EN-US' ? 'US English' :
    lang === 'EN-AU' ? 'Australian English' : lang;
  const neural = /online|natural|neural|google/i.test(v.name || '') ? 'Natural' : 'Standard';
  return { label: label || v.name, meta: `${accent} • ${neural}` };
}

let previewingVoiceName = '';

function playVoiceSample(voiceName) {
  if (!('speechSynthesis' in window)) return;
  const v = availableVoices.find((x) => x.name === voiceName);
  if (!v) return;
  killRecognition();
  window.speechSynthesis.cancel();
  previewingVoiceName = voiceName;
  renderVoiceCards();

  const utter = new SpeechSynthesisUtterance(
    'Hello! I am FlowQuote. Two units of 3 HP pump added. Total is forty-one thousand four hundred seventy-seven rupees.'
  );
  utter.voice = v;
  utter.lang = v.lang;
  utter.rate = voiceRate;
  utter.pitch = 1.04;
  utter.onend = () => { previewingVoiceName = ''; renderVoiceCards(); };
  utter.onerror = () => { previewingVoiceName = ''; renderVoiceCards(); };
  window.speechSynthesis.speak(utter);
}

function renderVoiceCards() {
  const container = document.getElementById('voice-list');
  if (!container) return;
  if (!availableVoices.length) {
    container.innerHTML = `<div class="muted-note">Loading browser voices...</div>`;
    return;
  }
  container.innerHTML = availableVoices
    .map((v) => {
      const { label, meta } = cleanVoiceLabel(v);
      const isActive = v.name === selectedVoiceName;
      const isPlaying = v.name === previewingVoiceName;
      return `
      <div class="voice-card ${isActive ? 'active' : ''}" data-voice="${v.name.replace(/"/g, '&quot;')}">
        <div class="voice-info">
          <div class="voice-title-row">
            <strong>${label}</strong>
            ${isActive ? '<span class="voice-active-tag">Selected</span>' : ''}
          </div>
          <span>${meta}</span>
        </div>
        <button class="voice-sample-btn ${isPlaying ? 'playing' : ''}" data-sample="${v.name.replace(/"/g, '&quot;')}" title="Play voice sample" aria-label="Play sample for ${label}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
            <line x1="12" y1="19" x2="12" y2="22"/>
          </svg>
        </button>
      </div>`;
    })
    .join('');

  container.querySelectorAll('.voice-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.voice-sample-btn')) return;
      selectedVoiceName = card.dataset.voice;
      localStorage.setItem('fq_voice', selectedVoiceName);
      renderVoiceCards();
    });
  });

  container.querySelectorAll('.voice-sample-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const vName = btn.dataset.sample;
      selectedVoiceName = vName;
      localStorage.setItem('fq_voice', selectedVoiceName);
      playVoiceSample(vName);
    });
  });
}

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const all = window.speechSynthesis.getVoices() || [];
  const ranked = all
    .filter((v) => (v.lang || '').toLowerCase().startsWith('en'))
    .sort((a, b) => scoreVoice(b) - scoreVoice(a));

  // Keep only top 5 curated distinct voices (preferring feminine & natural voices)
  const seenLabels = new Set();
  const curated = [];
  for (const v of ranked) {
    const { label } = cleanVoiceLabel(v);
    if (seenLabels.has(label.toLowerCase())) continue;
    seenLabels.add(label.toLowerCase());
    curated.push(v);
    if (curated.length >= 5) break;
  }

  availableVoices = curated;

  if (!availableVoices.some((v) => v.name === selectedVoiceName) && availableVoices.length > 0) {
    selectedVoiceName = availableVoices[0].name;
  }

  renderVoiceCards();
}

if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function getChosenVoice() {
  return availableVoices.find((v) => v.name === selectedVoiceName) || availableVoices[0] || null;
}

// --- DOM REFS ---
const SILENCE_MS = 1800;
const micBtn = document.getElementById('mic-btn');
const micLabel = document.getElementById('mic-label');
const micStatus = document.getElementById('mic-status');
const geminiStatus = document.getElementById('gemini-status');
const appStatePill = document.getElementById('app-state-pill');
const timerBadge = document.getElementById('timer-badge');
const waveform = document.getElementById('waveform');
const voiceDock = document.getElementById('voice-dock');
const spacePill = document.getElementById('space-pill');
const transcriptText = document.getElementById('transcript-text');
const dialogueLog = document.getElementById('dialogue-log');
const quoteEmpty = document.getElementById('quote-empty');
const quoteActive = document.getElementById('quote-active');
const quoteCustomer = document.getElementById('quote-customer');
const taxModeBadge = document.getElementById('tax-mode-badge');
const quoteRows = document.getElementById('quote-rows');
const reviewArea = document.getElementById('review-area');
const pdfActions = document.getElementById('pdf-actions');
const quickTemplateSelect = document.getElementById('quick-template-select');
const quickStateSelect = document.getElementById('quick-state-select');
const quickBuyerGstin = document.getElementById('quick-buyer-gstin');

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// --- LIVE CLOCK ---
function updateLiveClock() {
  const now = new Date();
  document.getElementById('live-date').textContent = now.toLocaleDateString('en-IN', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  });
  document.getElementById('live-time').textContent = now.toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
  });
}
updateLiveClock();
setInterval(updateLiveClock, 1000);

let audioCtx = null;
function playTone(freq, duration = 0.08, type = 'sine', gainVal = 0.04) {
  if (!soundEnabled) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {}
}

function killRecognition() {
  clearTimeout(silenceTimer);
  clearTimeout(releaseTimer);
  if (recognition) {
    const r = recognition;
    recognition = null;
    r.onresult = null;
    r.onend = null;
    r.onerror = null;
    r.onstart = null;
    try { r.abort(); } catch {}
  }
}

// --- NAVIGATION (Compass-style Left Rail) ---
const VIEW_TITLES = {
  studio: 'Quote Studio',
  catalog: 'Product Catalog',
  history: 'Quotation History',
  settings: 'Settings',
};

function switchView(viewName) {
  activeView = viewName;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-pane').forEach((pane) => {
    pane.classList.toggle('hidden', pane.id !== `view-${viewName}`);
  });
  document.getElementById('view-title').textContent = VIEW_TITLES[viewName] || 'FlowQuote';

  if (viewName === 'catalog') loadCatalogView();
  if (viewName === 'history') loadHistoryView();
  if (viewName === 'settings') { renderTemplateOptions(); loadVoices(); }
}

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

// --- APP STATE MANAGEMENT ---
function setState(next) {
  state = next;
  micBtn.classList.remove('listening', 'thinking');
  voiceDock.classList.remove('listening', 'thinking');
  waveform.classList.remove('active');
  appStatePill.className = `state-chip ${next}`;

  if (next === 'listening') {
    micBtn.classList.add('listening');
    voiceDock.classList.add('listening');
    waveform.classList.add('active');
    micLabel.textContent = spacebarHeld ? 'Listening — Release Space to Send' : 'Listening';
    appStatePill.textContent = 'Listening';
  } else if (next === 'parsing') {
    micBtn.classList.add('thinking');
    voiceDock.classList.add('thinking');
    micLabel.textContent = 'Processing';
    appStatePill.textContent = 'Processing';
  } else if (next === 'readback') {
    micLabel.textContent = 'Speaking';
    appStatePill.textContent = 'Speaking';
  } else if (next === 'pdf_ready') {
    micLabel.textContent = 'PDF Ready';
    appStatePill.textContent = 'PDF Ready';
  } else {
    micLabel.textContent = 'Ready to listen';
    appStatePill.textContent = 'Ready';
  }
}

function addGeminiTrace(text) {
  const div = document.createElement('div');
  div.className = 'gemini-trace';
  div.textContent = text;
  dialogueLog.appendChild(div);
  dialogueLog.scrollTop = dialogueLog.scrollHeight;
}

function addDialogue(role, text) {
  const div = document.createElement('div');
  div.className = `bubble ${role}`;
  div.textContent = text;
  dialogueLog.appendChild(div);
  dialogueLog.scrollTop = dialogueLog.scrollHeight;
}

function speakOnce(text) {
  killRecognition();
  if (!soundEnabled || !('speechSynthesis' in window) || !text) {
    setState('idle');
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const voice = getChosenVoice();
  if (voice) {
    utter.voice = voice;
    utter.lang = voice.lang;
  } else {
    utter.lang = LANG;
  }
  utter.rate = voiceRate;
  utter.pitch = 1.04;
  setState('readback');
  utter.onend = () => setState('idle');
  utter.onerror = () => setState('idle');
  window.speechSynthesis.speak(utter);
}

// --- VOICE CAPTURE (Single-Fire Guaranteed) ---
function finishTurn(turnId) {
  if (turnId !== activeTurnId || submittedTurnId === turnId) return;
  submittedTurnId = turnId;
  const spoken = liveBuffer.trim();
  liveBuffer = '';
  killRecognition();
  if (spoken) submitUtterance(spoken);
  else setState('idle');
}

function startListening() {
  if (state === 'listening') {
    finishTurn(activeTurnId);
    return;
  }
  if (isSubmitting) return;

  window.speechSynthesis?.cancel();
  killRecognition();
  playTone(480, 0.07);

  const turnId = ++activeTurnId;

  if (SpeechRecognition) {
    liveBuffer = '';
    const r = new SpeechRecognition();
    recognition = r;
    r.lang = LANG;
    r.interimResults = true;
    r.continuous = true;

    let committedFinal = '';

    r.onstart = () => {
      if (activeTurnId !== turnId) return;
      setState('listening');
      transcriptText.textContent = 'Listening...';
    };

    r.onresult = (e) => {
      if (activeTurnId !== turnId) return;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) committedFinal += e.results[i][0].transcript + ' ';
        else interim += e.results[i][0].transcript;
      }
      liveBuffer = (committedFinal + interim).trim();
      transcriptText.textContent = liveBuffer || 'Listening...';

      clearTimeout(silenceTimer);
      if (liveBuffer && !spacebarHeld) {
        silenceTimer = setTimeout(() => finishTurn(turnId), SILENCE_MS);
      }
    };

    r.onend = () => finishTurn(turnId);

    r.onerror = (err) => {
      if (activeTurnId !== turnId) return;
      killRecognition();
      if (err.error === 'no-speech' || err.error === 'aborted') {
        setState('idle');
        return;
      }
      startMediaRecorderFallback();
    };

    r.start();
  } else {
    startMediaRecorderFallback();
  }
}

async function startMediaRecorderFallback() {
  if (!navigator.mediaDevices?.getUserMedia) {
    micStatus.textContent = 'Mic blocked (use HTTPS)';
    micStatus.className = 'status-dot err';
    setState('idle');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setState('parsing');
      transcriptText.textContent = whisperReady ? 'Transcribing...' : 'Offline speech model unavailable.';
      const blob = new Blob(audioChunks, { type: 'audio/webm' });
      const fd = new FormData();
      fd.append('audio', blob, 'voice.webm');
      try {
        const res = await fetch('/api/stt', { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        submitUtterance(data.text);
      } catch (err) {
        transcriptText.textContent = err.message;
        setState('idle');
      }
    };
    setState('listening');
    mediaRecorder.start();
    setTimeout(() => {
      if (!spacebarHeld && mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
    }, 6000);
  } catch {
    micStatus.textContent = 'Mic denied';
    micStatus.className = 'status-dot err';
    setState('idle');
  }
}

async function submitUtterance(text) {
  const clean = String(text || '').trim();
  if (!clean || isSubmitting) return;

  isSubmitting = true;
  killRecognition();
  window.speechSynthesis?.cancel();

  speechEndTime = performance.now();
  transcriptText.textContent = clean;
  addDialogue('user', clean);
  setState('parsing');

  try {
    const res = await fetch('/api/utterance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, text: clean }),
    });
    const data = await res.json();

    if (data.duplicateIgnored) {
      setState('idle');
      return;
    }

    if (data.geminiUsed && geminiStatus) {
      geminiStatus.textContent = 'Gemini AI: Active';
      geminiStatus.className = 'status-dot ok';
    }
    if (data.geminiUsed) {
      if (Array.isArray(data.extractedCommands) && data.extractedCommands.length > 0) {
        addGeminiTrace(`Gemini understood: ${data.extractedCommands.join('  →  ')}`);
      } else if (data.action === 'conversational') {
        addGeminiTrace('Gemini ignored filler chatter');
      }
    }

    if (data.action === 'cancel') {
      resetUi();
      addDialogue('assistant', data.assistantReply || data.readback);
      speakOnce(data.readback);
      return;
    }

    if (data.action === 'created') {
      pdfActions.classList.add('hidden');
  lastPdfUrl = null;
  lastQuoteRecord = null;
      timerBadge.classList.add('hidden');
    }

    if (data.draft) {
      playTone(620, 0.07);
      renderDraft(data.draft, data.reviewPrompts, data.changedIndex);
    } else if (data.action === 'not_found') {
      playTone(320, 0.09);
    }

    addDialogue('assistant', data.assistantReply || data.readback);

    if (data.action === 'confirm') {
      await generatePdf();
      return;
    }

    if (data.readback) speakOnce(data.readback);
    else setState('idle');
  } catch (err) {
    transcriptText.textContent = 'Error: ' + err.message;
    addDialogue('assistant', 'Connection error.');
    setState('idle');
  } finally {
    isSubmitting = false;
  }
}

function fmt(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderStateSelect() {
  if (!quickStateSelect) return;
  quickStateSelect.innerHTML = availableStates
    .map((s) => `<option value="${s.code}">${s.name} (${s.code})</option>`)
    .join('');
}

function renderDraft(draft, reviewPrompts = [], changedIndex = null) {
  if (!draft) return;
  quoteEmpty.classList.add('hidden');
  quoteActive.classList.remove('hidden');
  quoteCustomer.textContent = draft.customer;

  if (quickStateSelect && draft.buyerStateCode) {
    quickStateSelect.value = draft.buyerStateCode;
  }
  if (quickBuyerGstin) {
    quickBuyerGstin.value = draft.buyerGstin || '';
  }

  const calc = draft.calculation;
  taxModeBadge.textContent =
    calc.gstMode === 'igst' ? 'IGST (Inter-State)' : calc.gstMode === 'without_gst' ? 'Without GST' : 'CGST + SGST';

  quoteRows.innerHTML = '';
  if (calc.items.length === 0) {
    quoteRows.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">Say "add" followed by a product name.</td></tr>`;
  } else {
    calc.items.forEach((item, idx) => {
      const tr = document.createElement('tr');
      if (changedIndex === idx) tr.classList.add('row-flash');
      tr.innerHTML = `
        <td>
          <strong>${item.name}</strong>
          <span class="item-sub">HSN ${item.hsn} • ${item.sku}</span>
        </td>
        <td class="num">${item.qty} ${item.unit}</td>
        <td class="num">${fmt(item.rate)}</td>
        <td class="num">${item.discount}%</td>
        <td class="num"><strong>${fmt(item.taxable)}</strong></td>
        <td class="num">${item.gst_rate}%</td>
      `;
      quoteRows.appendChild(tr);
    });
  }

  if (reviewPrompts && reviewPrompts.length > 0 && reviewPrompts[0].alternatives?.length > 0) {
    const p = reviewPrompts[0];
    reviewArea.classList.remove('hidden');
    const labels = ['first one', 'second one', 'third one'];
    reviewArea.innerHTML = `
      <div class="review-title">Did you mean one of these for "${p.query}" (${p.qty} ${p.unit || ''})?</div>
      <div class="review-cards">
        ${p.alternatives
          .slice(0, 3)
          .map(
            (alt, idx) => `
          <button class="review-card" data-choice="${labels[idx]}">
            <strong>${idx + 1}. ${alt.item.name}</strong>
            <span>₹${alt.item.rate}/${alt.item.unit} • ${Math.round(alt.confidence * 100)}%</span>
          </button>`
          )
          .join('')}
      </div>
      <button class="review-skip" id="btn-skip-review">Skip</button>
    `;
    reviewArea.querySelectorAll('.review-card').forEach((btn) => {
      btn.addEventListener('click', () => submitUtterance(btn.dataset.choice));
    });
    document.getElementById('btn-skip-review').addEventListener('click', () => submitUtterance('no'));
  } else {
    reviewArea.classList.add('hidden');
  }

  const s = calc.summary;
  document.getElementById('t-taxable').textContent = fmt(s.totalTaxable);
  document.getElementById('t-cgst').textContent = fmt(s.totalCgst);
  document.getElementById('t-sgst').textContent = fmt(s.totalSgst);
  document.getElementById('t-igst').textContent = fmt(s.totalIgst);
  document.getElementById('t-round').textContent = fmt(s.roundOff);
  document.getElementById('t-grand').textContent = '₹' + Number(s.grandTotal).toLocaleString('en-IN');

  document.getElementById('row-cgst').classList.toggle('hidden', calc.gstMode !== 'intra');
  document.getElementById('row-sgst').classList.toggle('hidden', calc.gstMode !== 'intra');
  document.getElementById('row-igst').classList.toggle('hidden', calc.gstMode !== 'igst');
}


function buildGreetingMessage(record) {
  const customer = record?.customer || 'Sir/Madam';
  const quoteNo = record?.quoteNumber || '';
  const buyerGstin = record?.buyerGstin || '';
  const items = record?.itemsSummary || '';
  const total = record?.grandTotal !== undefined ? `₹${Number(record.grandTotal).toLocaleString('en-IN')}` : '';
  const validStr = record?.validUntil
    ? new Date(record.validUntil).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '15 days from today';

  const lines = [
    `Hello ${customer},`,
    '',
    `Thank you, sir! Here is the quotation you asked for from *${sellerNameLoaded}*. Please find the quotation PDF attached.`,
    '',
    quoteNo ? `*Quotation No:* ${quoteNo}` : null,
    buyerGstin ? `*Buyer GSTIN:* ${buyerGstin}` : null,
    items ? `*Items:* ${items}` : null,
    total ? `*Grand Total:* ${total}` : null,
    '',
    `Please note that this quotation will be valid until *${validStr}*, so be sure to confirm before then to lock in these rates. Let us know if you need any changes!`,
    '',
    `Warm regards,`,
    `*${sellerNameLoaded}*`,
  ].filter((l) => l !== null);

  return lines.join('\n');
}

async function sharePdfToWhatsApp(record, fallbackUrl, triggerBtn = null) {
  const pdfPath = record?.pdfUrl || fallbackUrl;
  if (!pdfPath) return;

  const filename = `${record?.quoteNumber || 'FlowQuote-Quotation'}.pdf`;
  const greetingText = buildGreetingMessage(record);
  const originalLabel = triggerBtn ? triggerBtn.textContent : '';

  if (triggerBtn) triggerBtn.textContent = 'Preparing PDF...';

  try {
    const resp = await fetch(pdfPath);
    if (!resp.ok) throw new Error('Could not load PDF');
    const blob = await resp.blob();
    const pdfFile = new File([blob], filename, { type: 'application/pdf' });

    // Path 1: Native OS / Mobile Share Sheet (attaches the actual PDF file directly to WhatsApp!)
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      await navigator.share({
        title: `Quotation ${record?.quoteNumber || ''}`.trim(),
        text: greetingText,
        files: [pdfFile],
      });
      if (triggerBtn) triggerBtn.textContent = originalLabel;
      return;
    }

    // Path 2: Desktop Browser Fallback (WhatsApp Web URL cannot attach binary files directly)
    // Auto-download the PDF so it sits at the top of the user's Downloads for instant drag-and-drop,
    // and open WhatsApp with the warm greeting message (no ugly localhost link!).
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);

    window.open(`https://wa.me/?text=${encodeURIComponent(greetingText)}`, '_blank', 'noopener');
    addDialogue('assistant', `Saved ${filename} & opened WhatsApp with your greeting — just drop the PDF into the chat.`);
  } catch (err) {
    if (err && err.name !== 'AbortError') {
      window.open(`https://wa.me/?text=${encodeURIComponent(greetingText)}`, '_blank', 'noopener');
    }
  } finally {
    if (triggerBtn) triggerBtn.textContent = originalLabel;
  }
}

async function generatePdf() {
  setState('parsing');
  const res = await fetch('/api/quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, templateId: currentSettings.templateId }),
  });
  const data = await res.json();
  if (!res.ok) {
    addDialogue('assistant', data.error || 'PDF failed.');
    setState('idle');
    return;
  }

  lastPdfUrl = data.pdfUrl;
  lastQuoteRecord = data.record || null;
  const elapsed = speechEndTime ? ((performance.now() - speechEndTime) / 1000).toFixed(2) : '0.30';
  timerBadge.textContent = `${elapsed}s`;
  timerBadge.classList.remove('hidden');

  if (typeof data.historyCount === 'number') {
    document.getElementById('nav-history-count').textContent = data.historyCount;
  }

  document.getElementById('btn-download').href = lastPdfUrl;
  pdfActions.classList.remove('hidden');
  setState('pdf_ready');
  addDialogue('assistant', `Quotation ${data.quoteNumber} ready (${data.record?.templateName || ''}).`);
  speakOnce(`Your quotation ${data.quoteNumber} is ready.`);
}

function resetUi() {
  quoteEmpty.classList.remove('hidden');
  quoteActive.classList.add('hidden');
  pdfActions.classList.add('hidden');
  timerBadge.classList.add('hidden');
  transcriptText.textContent = 'Hold Space or click the mic to dictate...';
  setState('idle');
}

// --- FULL-PAGE CATALOG VIEW ---
async function loadCatalogView() {
  try {
    const res = await fetch('/api/catalog');
    const data = await res.json();
    catalogItemsCache = data.items || [];
    document.getElementById('catalog-meta').textContent = `${data.count} items • Source: ${data.source}`;
    document.getElementById('nav-catalog-count').textContent = data.count;
    renderCatalogRows(catalogItemsCache);
  } catch {}
}

function renderCatalogRows(items) {
  const tbody = document.getElementById('catalog-table-body');
  tbody.innerHTML = items
    .map(
      (i) => `
      <tr>
        <td><code>${i.sku}</code></td>
        <td><strong>${i.name}</strong></td>
        <td>${i.hsn}</td>
        <td>${i.unit}</td>
        <td class="num">₹${Number(i.rate).toLocaleString('en-IN')}</td>
        <td class="num">${i.gst_rate}%</td>
      </tr>`
    )
    .join('');
}

document.getElementById('catalog-search').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  if (!q) return renderCatalogRows(catalogItemsCache);
  renderCatalogRows(
    catalogItemsCache.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        String(i.hsn).includes(q)
    )
  );
});

// --- FULL-PAGE HISTORY VIEW ---
async function loadHistoryView() {
  try {
    const res = await fetch('/api/history');
    const data = await res.json();
    historyCache = data.history || [];
    document.getElementById('history-subtitle').textContent = `${data.count} previous quotation${data.count === 1 ? '' : 's'}`;
    document.getElementById('nav-history-count').textContent = data.count;
    renderHistoryCards(historyCache);
  } catch {}
}

function renderHistoryCards(items) {
  const grid = document.getElementById('history-grid');
  if (!items.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--muted);padding:48px 16px;">No quotations generated yet. Say "confirm" in Quote Studio to save one here.</div>`;
    return;
  }
  const now = Date.now();
  grid.innerHTML = items
    .map((h) => {
      const created = new Date(h.createdAt);
      const validUntil = new Date(h.validUntil);
      const msLeft = validUntil.getTime() - now;
      const daysLeft = Math.ceil(msLeft / 86400000);
      const isValid = msLeft >= 0;
      const fmtDT = (d) =>
        d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ', ' +
        d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

      return `
      <div class="hist-card">
        <div class="hist-top">
          <div>
            <strong>${h.customer}</strong>
            <span class="hist-qn">${h.quoteNumber} • ${h.itemCount} item${h.itemCount === 1 ? '' : 's'}</span>
          </div>
          <div class="hist-total">₹${Number(h.grandTotal).toLocaleString('en-IN')}</div>
        </div>
        <div class="hist-badges">
          <span class="valid-pill ${isValid ? 'ok' : 'exp'}">${isValid ? `Valid • ${daysLeft}d left` : 'Expired'}</span>
          <span class="tpl-pill">${h.templateName || h.templateId}</span>
          <span class="tpl-pill">${h.gstMode === 'igst' ? 'IGST' : h.gstMode === 'without_gst' ? 'No GST' : 'CGST+SGST'}</span>
        </div>
        <div class="hist-meta">
          ${h.buyerGstin ? `<div><strong>Buyer GSTIN:</strong> ${h.buyerGstin}</div>` : ''}
          <div><strong>Issued:</strong> ${fmtDT(created)}</div>
          <div><strong>Valid Until:</strong> ${validUntil.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
          <div><strong>Items:</strong> ${h.itemsSummary}</div>
        </div>
        <div class="hist-actions">
          <a class="hist-btn primary" href="${h.pdfUrl}" target="_blank">Open PDF</a>
          <button class="hist-btn whatsapp btn-wa-hist" data-qn="${h.quoteNumber}">💬 WhatsApp</button>
          <button class="hist-btn del btn-del-hist" data-qn="${h.quoteNumber}">✕</button>
        </div>
      </div>`;
    })
    .join('');

  grid.querySelectorAll('.btn-wa-hist').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = historyCache.find((item) => item.quoteNumber === btn.dataset.qn);
      if (!rec) return;
      sharePdfToWhatsApp(rec, rec.pdfUrl, btn);
    });
  });
  grid.querySelectorAll('.btn-del-hist').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/history/${encodeURIComponent(btn.dataset.qn)}`, { method: 'DELETE' });
      loadHistoryView();
    });
  });
}

document.getElementById('history-search').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  if (!q) return renderHistoryCards(historyCache);
  renderHistoryCards(
    historyCache.filter(
      (h) => h.customer.toLowerCase().includes(q) || h.quoteNumber.toLowerCase().includes(q)
    )
  );
});

// --- SETTINGS & TEMPLATES ---
function renderTemplateOptions() {
  const container = document.getElementById('template-list');
  if (!container) return;
  container.innerHTML = availableTemplates
    .map(
      (t) => `
      <button class="tpl-card ${t.id === currentSettings.templateId ? 'active' : ''}" data-tpl="${t.id}">
        <span class="tpl-swatch" style="background:${t.accent}"></span>
        <div>
          <strong>${t.name}</strong>
          <span>${t.description}</span>
        </div>
        ${t.id === currentSettings.templateId ? '<span class="tpl-check">Active</span>' : ''}
      </button>`
    )
    .join('');

  container.querySelectorAll('.tpl-card').forEach((btn) => {
    btn.addEventListener('click', () => selectTemplate(btn.dataset.tpl));
  });
}

async function selectTemplate(tplId) {
  currentSettings.templateId = tplId;
  if (quickTemplateSelect) quickTemplateSelect.value = tplId;
  renderTemplateOptions();
  try {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateId: tplId }),
    });
  } catch {}
}

quickTemplateSelect.addEventListener('change', (e) => selectTemplate(e.target.value));


quickBuyerGstin.addEventListener('change', async (e) => {
  const val = e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 15);
  e.target.value = val;
  try {
    const res = await fetch('/api/draft/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, buyerGstin: val }),
    });
    const data = await res.json();
    if (res.ok && data.draft) {
      renderDraft(data.draft);
      if (val) addDialogue('assistant', `Buyer GSTIN updated to ${val}.`);
    }
  } catch {}
});

quickStateSelect.addEventListener('change', async (e) => {
  const stateCode = e.target.value;
  try {
    const res = await fetch('/api/draft/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, stateCode }),
    });
    const data = await res.json();
    if (res.ok && data.draft) {
      renderDraft(data.draft);
      addDialogue('assistant', `State updated to ${data.draft.buyerStateName} (${data.draft.gstMode === 'igst' ? 'IGST' : 'CGST + SGST'}).`);
    }
  } catch {}
});



const rateInput = document.getElementById('voice-rate');
const rateVal = document.getElementById('rate-val');
rateInput.value = voiceRate;
rateVal.textContent = `${voiceRate.toFixed(2)}x`;
rateInput.addEventListener('input', (e) => {
  voiceRate = Number(e.target.value);
  rateVal.textContent = `${voiceRate.toFixed(2)}x`;
  localStorage.setItem('fq_rate', String(voiceRate));
});



async function handleCsvUpload(file, statusEl) {
  if (!file) return;
  const fd = new FormData();
  fd.append('catalog', file);
  statusEl.classList.remove('hidden');
  statusEl.textContent = 'Uploading...';
  try {
    const res = await fetch('/api/catalog', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    statusEl.textContent = `Loaded ${data.count} items from ${file.name}`;
    document.getElementById('nav-catalog-count').textContent = data.count;
    document.getElementById('settings-upload-msg').textContent = `Active: ${file.name} (${data.count} items)`;
    if (activeView === 'catalog') loadCatalogView();
  } catch (err) {
    statusEl.textContent = err.message;
  }
}

document.getElementById('csv-upload-catalog').addEventListener('change', (e) => {
  handleCsvUpload(e.target.files[0], document.getElementById('catalog-upload-msg'));
});
document.getElementById('csv-upload-settings').addEventListener('change', (e) => {
  handleCsvUpload(e.target.files[0], document.getElementById('settings-upload-msg'));
});

document.getElementById('btn-save-validity').addEventListener('click', async () => {
  const days = Number(document.getElementById('validity-days').value) || 15;
  const res = await fetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ validityDays: days }),
  });
  if (res.ok) {
    const data = await res.json();
    currentSettings = data.settings;
    const btn = document.getElementById('btn-save-validity');
    btn.textContent = 'Saved';
    setTimeout(() => (btn.textContent = 'Save'), 1500);
  }
});

document.getElementById('btn-sound').addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  document.getElementById('sound-icon').textContent = soundEnabled ? '🔊' : '🔇';
  document.getElementById('voice-chip-label').textContent = soundEnabled ? 'Voice On' : 'Muted';
  if (!soundEnabled) window.speechSynthesis?.cancel();
});

document.getElementById('btn-clear-log').addEventListener('click', () => {
  dialogueLog.innerHTML = '';
});

micBtn.addEventListener('click', startListening);
document.getElementById('btn-print').addEventListener('click', () => {
  if (!lastPdfUrl) return;
  const w = window.open(lastPdfUrl, '_blank');
  if (w) w.onload = () => w.print();
});
document.getElementById('btn-whatsapp').addEventListener('click', (e) => {
  if (!lastPdfUrl) return;
  sharePdfToWhatsApp(lastQuoteRecord, lastPdfUrl, e.currentTarget);
});
document.getElementById('btn-new').addEventListener('click', () => submitUtterance('cancel'));

// --- SPACEBAR PUSH-TO-TALK ---
function isTypingElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (activeView !== 'studio') return;
  if (isTypingElement(document.activeElement)) return;

  e.preventDefault();
  if (e.repeat || spacebarHeld || isSubmitting) return;

  spacebarHeld = true;
  if (spacePill) spacePill.classList.add('held');
  clearTimeout(releaseTimer);
  clearTimeout(silenceTimer);

  if (state !== 'listening') startListening();
});

window.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !spacebarHeld) return;
  e.preventDefault();
  spacebarHeld = false;
  if (spacePill) spacePill.classList.remove('held');

  const turn = activeTurnId;
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    if (spacebarHeld) return;
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
    } else if (state === 'listening' && activeTurnId === turn) {
      finishTurn(turn);
    }
  }, 350);
});

window.addEventListener('blur', () => {
  if (spacebarHeld) {
    spacebarHeld = false;
    if (spacePill) spacePill.classList.remove('held');
    if (state === 'listening') finishTurn(activeTurnId);
  }
});

// --- INIT ---
async function init() {
  renderStateSelect();
  renderTemplateOptions();

  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  const isSecure = location.protocol === 'https:' || isLocal;
  if (!isSecure) {
    micStatus.textContent = `Open https://${location.hostname}:3443`;
    micStatus.className = 'status-dot err';
  } else if (!SpeechRecognition && !navigator.mediaDevices) {
    micStatus.textContent = 'Mic unavailable';
    micStatus.className = 'status-dot err';
  } else {
    micStatus.textContent = 'Mic ready';
    micStatus.className = 'status-dot ok';
  }

  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    whisperReady = data.whisperReady;
    if (geminiStatus) {
      if (data.geminiConfigured) {
        const st = data.geminiStatus?.lastStatus || '';
        if (st.startsWith('http_') || st === 'timeout' || st === 'network_error') {
          geminiStatus.textContent = `Gemini: Fallback (${st})`;
          geminiStatus.className = 'status-dot err';
        } else {
          geminiStatus.textContent = 'Gemini AI: Active';
          geminiStatus.className = 'status-dot ok';
        }
      } else {
        geminiStatus.textContent = 'Gemini: Key not set';
        geminiStatus.className = 'status-dot';
      }
    }
    if (data.settings) currentSettings = data.settings;
    if (Array.isArray(data.templates) && data.templates.length > 0) availableTemplates = data.templates;
    if (Array.isArray(data.states) && data.states.length > 0) {
      availableStates = data.states;
      renderStateSelect();
    }
    sellerNameLoaded = data.sellerName || 'FlowQuote';
    document.getElementById('seller-card').textContent = `${data.sellerName}\nGSTIN: ${data.sellerGstin}`;
    document.getElementById('nav-catalog-count').textContent = data.catalogCount;
    document.getElementById('nav-history-count').textContent = data.historyCount || 0;
    document.getElementById('validity-days').value = currentSettings.validityDays || 15;
    document.getElementById('settings-upload-msg').textContent = `Active: ${data.catalogSource}`;
    if (quickTemplateSelect) quickTemplateSelect.value = currentSettings.templateId;
    renderTemplateOptions();
  } catch {}
}

init();
