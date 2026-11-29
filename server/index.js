require('./env').loadLocalEnv();
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { parse } = require('csv-parse/sync');

const { calculateQuote } = require('./gst');
const { createMatcher } = require('./matcher');
const {
  isNewQuoteIntent,
  isFillerOnlyChatter,
  detectGstMode,
  extractCustomer,
  extractUnknownNounPhrase,
  prepareNormalizedSpeech,
  extractBuyerGstin,
} = require('./parser');
const { handleCommand, addOrMergeItem } = require('./commands');
const { checkWhisperReady, transcribeAudio } = require('./stt');
const { generateQuotePdf, TEMPLATES } = require('./pdf');
const { INDIAN_STATES, findStateByCode, detectIndianState } = require('./states');
const { isGeminiConfigured, getGeminiDiagnostic, extractCommandsWithGemini } = require('./gemini');

const app = express();
const PORT = process.env.PORT || 3000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const DATA_DIR = path.join(__dirname, '..', 'data');
const GENERATED_DIR = path.join(__dirname, '..', 'generated');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const LEARNED_PATH = path.join(DATA_DIR, 'learned_aliases.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const HISTORY_PATH = path.join(DATA_DIR, 'history.json');

fs.mkdirSync(GENERATED_DIR, { recursive: true });

const seller = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'seller.sample.json'), 'utf8'));
let matcher = null;
let quoteCounter = 1;
let catalogSource = 'catalog.sample.csv';
let catalogUpdatedAt = new Date().toISOString();
const sessions = new Map();
const lastUtteranceBySession = new Map();

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {}
  return fallback;
}

function writeJsonSafe(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch {}
}

let settings = {
  templateId: 'classic',
  validityDays: 15,
  ...readJsonSafe(SETTINGS_PATH, {}),
};

let history = readJsonSafe(HISTORY_PATH, []);
if (Array.isArray(history) && history.length > 0) {
  quoteCounter = history.length + 1;
} else {
  history = [];
}

function loadCatalogFromCsv(csvString, sourceName = 'catalog.sample.csv') {
  const records = parse(csvString, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  matcher = createMatcher(records, readJsonSafe(LEARNED_PATH, {}));
  catalogSource = sourceName;
  catalogUpdatedAt = new Date().toISOString();
  return records.length;
}

const defaultCsv = fs.readFileSync(path.join(DATA_DIR, 'catalog.sample.csv'), 'utf8');
loadCatalogFromCsv(defaultCsv, 'catalog.sample.csv');

app.use(express.json());
app.use(express.static(PUBLIC_DIR));
app.use('/generated', express.static(GENERATED_DIR));

function buildReadback(draft, calc) {
  const parts = [];
  if (calc.items.length > 0) {
    const summaryList = calc.items.map((item) => {
      const disc = item.discount > 0 ? `, ${item.discount} percent off` : '';
      return `${item.qty} ${item.unit} ${item.name}${disc}`;
    });
    parts.push(`${summaryList.join('; ')}; total rupees ${calc.summary.grandTotal.toLocaleString('en-IN')}.`);
  }

  if (draft.pendingConfirmations && draft.pendingConfirmations.length > 0) {
    const p = draft.pendingConfirmations[0];
    const top = p.alternatives[0];
    parts.push(`Did you mean ${top.item.name} (${p.qty} ${p.unit || top.item.unit})? Say yes or second one.`);
  } else if (calc.items.length > 0) {
    parts.push('Any changes, or say confirm?');
  }
  return parts.join(' ').trim();
}

function makeQuoteNumber() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const seq = String(quoteCounter++).padStart(3, '0');
  return `FQ-${ymd}-${seq}`;
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/status', async (_req, res) => {
  const whisperReady = await checkWhisperReady();
  const aiKey = (process.env.OPENAI_API_KEY || '').trim();
  const aiKeySet = Boolean(aiKey && aiKey !== 'your_key_here');
  res.json({
    whisperReady,
    aiKeySet,
    geminiConfigured: isGeminiConfigured(),
    geminiStatus: getGeminiDiagnostic(),
    catalogCount: matcher.catalog.length,
    catalogSource,
    catalogUpdatedAt,
    historyCount: history.length,
    settings,
    templates: Object.values(TEMPLATES),
    sellerName: seller.name,
    sellerGstin: seller.gstin,
    sellerStateCode: seller.stateCode,
    sellerStateName: seller.stateName,
    states: INDIAN_STATES.map((s) => ({ code: s.code, name: s.name })),
  });
});

app.get('/api/settings', (_req, res) => {
  res.json({ settings, templates: Object.values(TEMPLATES) });
});

app.post('/api/settings', (req, res) => {
  const { templateId, validityDays } = req.body || {};
  if (templateId && TEMPLATES[templateId]) {
    settings.templateId = templateId;
  }
  if (validityDays !== undefined) {
    const d = Math.max(1, Math.min(365, Number(validityDays) || 15));
    settings.validityDays = d;
  }
  writeJsonSafe(SETTINGS_PATH, settings);
  res.json({ ok: true, settings });
});

app.get('/api/history', (_req, res) => {
  res.json({ count: history.length, history });
});

app.delete('/api/history/:quoteNumber', (req, res) => {
  const qn = req.params.quoteNumber;
  history = history.filter((h) => h.quoteNumber !== qn);
  writeJsonSafe(HISTORY_PATH, history);
  res.json({ ok: true, count: history.length });
});

app.get('/api/catalog', (_req, res) => {
  const items = matcher.catalog.map(({ _normName, _aliasesList, _normAliases, _tokens, _specs, ...rest }) => rest);
  res.json({ count: items.length, source: catalogSource, updatedAt: catalogUpdatedAt, items });
});

app.post('/api/catalog', upload.single('catalog'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No CSV file uploaded.' });
  try {
    const count = loadCatalogFromCsv(req.file.buffer.toString('utf8'), req.file.originalname || 'custom.csv');
    res.json({ ok: true, count, source: catalogSource, updatedAt: catalogUpdatedAt });
  } catch (err) {
    res.status(400).json({ error: 'Invalid CSV format: ' + err.message });
  }
});

app.post('/api/stt', upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No audio file received.' });
  try {
    const text = await transcribeAudio(req.file.buffer, req.file.originalname, req.file.mimetype);
    res.json({ text });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

function executeDeterministicUtterance(trimmed, sessionId) {
  let draft = sessions.get(sessionId);

  // Guard: pure filler/chatter ("Okay, do this", "Wait a second", "Hmm alright") -> NEVER search catalog!
  if (isFillerOnlyChatter(trimmed)) {
    const msg = draft
      ? 'Listening. Say add, cut, remove, rename, change, review, or confirm.'
      : 'Listening. Tell me the customer name and products to add.';
    return {
      sessionId,
      action: 'conversational',
      changeType: 'none',
      assistantReply: msg,
      draft: draft ? { ...draft, calculation: calculateQuote(draft.items, { sellerStateCode: seller.stateCode, gstMode: draft.gstMode }) } : null,
      readback: '',
      reviewPrompts: draft?.pendingConfirmations || [],
    };
  }

  if (!draft && /\brename\b/i.test(trimmed)) {
    draft = { customer: 'Walk-in Customer', gstMode: 'intra', sellerStateCode: seller.stateCode, buyerStateCode: seller.stateCode, buyerStateName: seller.stateName, buyerGstin: '', items: [], pendingConfirmations: [] };
    sessions.set(sessionId, draft);
  }

  if (!draft || isNewQuoteIntent(trimmed)) {
    const gstMode = detectGstMode(trimmed, seller.stateCode);
    const initState = detectIndianState(trimmed);
    const initGstin = extractBuyerGstin(trimmed);
    const gstinState = initGstin ? findStateByCode(initGstin.gstin.slice(0, 2)) : null;
    const resolvedState = initState || gstinState;
    const { customer, remaining } = extractCustomer(trimmed);
    const norm = prepareNormalizedSpeech(remaining);
    const extracted = matcher.extractProductsFromSpeech(norm);

    const tempDraft = {
      customer: customer || 'Walk-in Customer',
      gstMode,
      sellerStateCode: seller.stateCode,
      buyerStateCode: resolvedState ? resolvedState.code : seller.stateCode,
      buyerStateName: resolvedState ? resolvedState.name : seller.stateName,
      buyerGstin: initGstin ? initGstin.gstin : '',
      items: [],
      pendingConfirmations: [],
    };

    for (const ext of extracted) {
      const m = ext.match;
      if (m.status === 'auto') {
        addOrMergeItem(tempDraft, {
          ...m.item,
          qty: ext.qty,
          discount: ext.discount || 0,
          originalQuery: ext.query,
          confidence: m.confidence,
          alternatives: m.alternatives,
          needs_review: false,
        });
      } else if (m.status === 'confirm') {
        tempDraft.pendingConfirmations.push({
          query: ext.query,
          qty: ext.qty,
          unit: ext.unit || m.item.unit,
          discount: ext.discount || 0,
          confidence: m.confidence,
          alternatives: m.alternatives,
        });
      }
    }

    if (tempDraft.items.length === 0 && tempDraft.pendingConfirmations.length === 0 && customer) {
      draft = tempDraft;
      sessions.set(sessionId, draft);
      const calc = calculateQuote([], { sellerStateCode: seller.stateCode, gstMode });
      const msg = `Started quotation for ${customer}. Say "add" followed by a product.`;
      return {
        sessionId,
        action: 'created',
        changeType: 'created',
        assistantReply: msg,
        draft: { ...draft, calculation: calc },
        readback: msg,
        reviewPrompts: [],
      };
    }

    if (tempDraft.items.length === 0 && tempDraft.pendingConfirmations.length === 0 && !customer) {
      const unknown = extractUnknownNounPhrase(remaining || trimmed);
      if (!unknown) {
        return {
          sessionId,
          action: 'conversational',
          changeType: 'none',
          assistantReply: 'Listening. Tell me the customer name and products to add.',
          draft: null,
          readback: '',
          reviewPrompts: [],
        };
      }
      const msg = `I can't find "${unknown}" in the catalog.`;
      return {
        sessionId,
        action: 'not_found',
        changeType: 'none',
        assistantReply: msg,
        draft: null,
        readback: msg,
        reviewPrompts: [],
      };
    }

    draft = tempDraft;
    sessions.set(sessionId, draft);
    const calc = calculateQuote(draft.items, { sellerStateCode: seller.stateCode, gstMode });
    const replyParts = [];
    if (draft.items.length > 0) {
      replyParts.push(`Added ${draft.items.length} item${draft.items.length === 1 ? '' : 's'} for ${draft.customer}.`);
    }
    if (draft.pendingConfirmations.length > 0) {
      const p = draft.pendingConfirmations[0];
      const top = p.alternatives[0];
      replyParts.push(`Did you mean ${top.item.name} (${p.qty} ${p.unit})?`);
    }
    return {
      sessionId,
      action: 'created',
      changeType: 'created',
      assistantReply: replyParts.join(' '),
      draft: { ...draft, calculation: calc },
      readback: buildReadback(draft, calc),
      reviewPrompts: draft.pendingConfirmations,
    };
  }

  const result = handleCommand(trimmed, draft, matcher, () => writeJsonSafe(LEARNED_PATH, matcher.getLearnedAliases()));
  if (result.action === 'cancel') {
    sessions.delete(sessionId);
    return {
      sessionId,
      action: 'cancel',
      changeType: 'cancel',
      assistantReply: result.message,
      draft: null,
      readback: result.message,
      reviewPrompts: [],
    };
  }

  const calc = calculateQuote(draft.items, { sellerStateCode: seller.stateCode, gstMode: draft.gstMode });
  const readback =
    result.action === 'confirm'
      ? result.message
      : result.action === 'repeat'
        ? buildReadback(draft, calc)
        : result.action === 'not_found'
          ? result.message
          : result.action === 'conversational'
            ? ''
            : `${result.message}${draft.pendingConfirmations?.length ? '' : (calc.items.length ? ` Total is rupees ${calc.summary.grandTotal.toLocaleString('en-IN')}.` : '')}`.trim();

  return {
    sessionId,
    action: result.action,
    changeType: result.changeType || 'updated',
    changedIndex: typeof result.changedIndex === 'number' ? result.changedIndex : null,
    assistantReply: result.message || 'Read quote back.',
    draft: { ...draft, calculation: calc },
    readback,
    reviewPrompts: draft.pendingConfirmations || [],
  };
}

app.post('/api/utterance', async (req, res) => {
  const { sessionId = 'default', text = '' } = req.body || {};
  const trimmed = String(text || '').trim();
  if (!trimmed) return res.status(400).json({ error: 'Empty transcript' });

  const prev = lastUtteranceBySession.get(sessionId);
  const now = Date.now();
  if (prev && prev.text === trimmed.toLowerCase() && now - prev.time < 4000) {
    return res.json({ ...prev.response, duplicateIgnored: true });
  }

  let payload = null;
  const currentDraft = sessions.get(sessionId) || null;

  // Step 1: When GEMINI_API_KEY is active, let Gemini read the FULL messy conversation,
  // strip fillers/swears/thank-yous, resolve self-corrections, and extract clean commands.
  if (isGeminiConfigured()) {
    const gem = await extractCommandsWithGemini({
      utterance: trimmed,
      draft: currentDraft,
      catalog: matcher.catalog,
      sellerStateName: seller.stateName,
    });

    if (gem.reason === 'ok') {
      if (gem.isChatterOnly || gem.commands.length === 0) {
        const activeDraft = sessions.get(sessionId) || null;
        const calc = activeDraft
          ? calculateQuote(activeDraft.items, { sellerStateCode: seller.stateCode, gstMode: activeDraft.gstMode })
          : null;
        payload = {
          sessionId,
          action: 'conversational',
          changeType: 'none',
          assistantReply: gem.replyNote || (activeDraft
            ? 'Listening. Say add, cut, remove, rename, review, or confirm.'
            : 'Listening. Tell me the customer name and products to add.'),
          draft: activeDraft ? { ...activeDraft, calculation: calc } : null,
          readback: '',
          reviewPrompts: activeDraft?.pendingConfirmations || [],
          geminiUsed: true,
          extractedCommands: [],
          geminiComment: gem.replyNote || '',
        };
      } else {
        // Step 2: Execute every extracted command cleanly through our deterministic engine!
        const stepReplies = [];
        let lastRes = null;
        let wantsConfirm = false;
        let wantsRepeat = false;
        let wasCancelled = false;
        let wasCreated = false;
        let changedIndex = null;
        let changeType = 'updated';

        for (const cmd of gem.commands) {
          const stepRes = executeDeterministicUtterance(cmd, sessionId);
          lastRes = stepRes;
          if (stepRes.action === 'cancel') {
            wasCancelled = true;
            stepReplies.push(stepRes.assistantReply);
            break;
          }
          if (stepRes.action === 'created') wasCreated = true;
          if (stepRes.action === 'confirm') wantsConfirm = true;
          if (stepRes.action === 'repeat') wantsRepeat = true;
          if (typeof stepRes.changedIndex === 'number') changedIndex = stepRes.changedIndex;
          if (stepRes.changeType && stepRes.changeType !== 'none') changeType = stepRes.changeType;
          if (stepRes.assistantReply && stepRes.action !== 'repeat') {
            stepReplies.push(stepRes.assistantReply);
          }
        }

        if (wasCancelled) {
          payload = {
            ...lastRes,
            geminiUsed: true,
            extractedCommands: gem.commands,
            geminiComment: gem.replyNote || '',
          };
        } else {
          const finalDraft = sessions.get(sessionId) || null;
          const finalCalc = finalDraft
            ? calculateQuote(finalDraft.items, { sellerStateCode: seller.stateCode, gstMode: finalDraft.gstMode })
            : null;

          const combinedReply = stepReplies.filter(Boolean).join(' ').trim()
            || (wantsRepeat ? 'Reading your updated quotation.' : (lastRes?.assistantReply || 'Updated quotation.'));

          let finalAction = lastRes?.action || 'updated';
          if (wantsConfirm && finalDraft && finalDraft.items.length > 0) finalAction = 'confirm';
          else if (wasCreated && !wantsConfirm) finalAction = 'created';
          else if (wantsRepeat && stepReplies.length === 0) finalAction = 'repeat';

          let finalReadback = '';
          if (finalAction === 'confirm') {
            finalReadback = 'Generating quotation PDF.';
          } else if (wantsRepeat && finalDraft && finalCalc) {
            finalReadback = buildReadback(finalDraft, finalCalc);
          } else if (finalDraft && finalCalc && finalCalc.items.length > 0) {
            finalReadback = `${combinedReply}${finalDraft.pendingConfirmations?.length ? '' : ` Total is rupees ${finalCalc.summary.grandTotal.toLocaleString('en-IN')}.`}`.trim();
          } else {
            finalReadback = combinedReply;
          }

          payload = {
            sessionId,
            action: finalAction,
            changeType,
            changedIndex,
            assistantReply: combinedReply,
            draft: finalDraft ? { ...finalDraft, calculation: finalCalc } : null,
            readback: finalReadback,
            reviewPrompts: finalDraft?.pendingConfirmations || [],
            geminiUsed: true,
            extractedCommands: gem.commands,
            geminiComment: gem.replyNote || '',
          };
        }
      }
    }
  }

  // Step 3: Zero-key or fallback deterministic path
  if (!payload) {
    payload = {
      ...executeDeterministicUtterance(trimmed, sessionId),
      geminiUsed: false,
      extractedCommands: [],
      geminiComment: '',
    };
  }

  lastUtteranceBySession.set(sessionId, { text: trimmed.toLowerCase(), time: now, response: payload });
  res.json(payload);
});


app.post('/api/draft/state', (req, res) => {
  const { sessionId = 'default', stateCode, gstMode, buyerGstin } = req.body || {};
  const draft = sessions.get(sessionId);
  if (!draft) return res.status(400).json({ error: 'No active draft.' });

  if (typeof buyerGstin === 'string') {
    const cleanGstin = buyerGstin.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 15);
    draft.buyerGstin = cleanGstin;
    if (cleanGstin.length >= 2) {
      const gstState = findStateByCode(cleanGstin.slice(0, 2));
      if (gstState) {
        draft.buyerStateCode = gstState.code;
        draft.buyerStateName = gstState.name;
        if (draft.gstMode !== 'without_gst') {
          draft.gstMode = gstState.code === String(seller.stateCode) ? 'intra' : 'igst';
        }
      }
    }
  }
  if (stateCode) {
    const st = findStateByCode(stateCode);
    if (st) {
      draft.buyerStateCode = st.code;
      draft.buyerStateName = st.name;
      if (draft.gstMode !== 'without_gst') {
        draft.gstMode = st.code === String(seller.stateCode) ? 'intra' : 'igst';
      }
    }
  }
  if (gstMode && ['intra', 'igst', 'without_gst'].includes(gstMode)) {
    draft.gstMode = gstMode;
  }

  const calc = calculateQuote(draft.items, {
    sellerStateCode: seller.stateCode,
    buyerStateCode: draft.buyerStateCode || seller.stateCode,
    gstMode: draft.gstMode,
  });
  res.json({ ok: true, draft: { ...draft, calculation: calc } });
});

app.post('/api/quote', async (req, res) => {
  const { sessionId = 'default', templateId } = req.body || {};
  const draft = sessions.get(sessionId);
  if (!draft || !draft.items.length) {
    return res.status(400).json({ error: 'No confirmed items in the quotation yet.' });
  }
  const calc = calculateQuote(draft.items, { sellerStateCode: seller.stateCode, gstMode: draft.gstMode });
  const quoteNumber = makeQuoteNumber();
  const chosenTpl = (templateId && TEMPLATES[templateId]) ? templateId : settings.templateId;

  try {
    const pdf = await generateQuotePdf({
      quoteNumber,
      seller,
      customer: draft.customer,
      calculation: calc,
      outputDir: GENERATED_DIR,
      templateId: chosenTpl,
      validityDays: settings.validityDays,
      buyerStateName: draft.buyerStateName || seller.stateName,
      buyerStateCode: draft.buyerStateCode || seller.stateCode,
      buyerGstin: draft.buyerGstin || '',
    });

    const record = {
      quoteNumber,
      customer: draft.customer,
      buyerGstin: draft.buyerGstin || '',
      createdAt: pdf.createdAt,
      validUntil: pdf.validUntil,
      validityDays: settings.validityDays,
      templateId: pdf.templateId,
      templateName: pdf.templateName,
      gstMode: calc.gstMode,
      itemCount: calc.items.length,
      itemsSummary: calc.items.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(', '),
      grandTotal: calc.summary.grandTotal,
      pdfUrl: pdf.pdfUrl,
    };

    history.unshift(record);
    writeJsonSafe(HISTORY_PATH, history);

    res.json({ quoteNumber, pdfUrl: pdf.pdfUrl, record, historyCount: history.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate PDF: ' + err.message });
  }
});

app.listen(PORT, () => {
  console.log(`FlowQuote running on http://localhost:${PORT}`);
});
