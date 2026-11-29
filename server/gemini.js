// Conversational command extractor powered by Gemini for FlowQuote.
// Reads messy, long, natural shop-counter speech (fillers, corrections, curses, thank-yous, Tanglish/Hinglish),
// strips all chatter, and extracts clean ordered commands for FlowQuote's deterministic engine.
// Safely no-ops when GEMINI_API_KEY is unset so the app ALWAYS starts without secret keys.

const MODEL_CANDIDATES = [
  process.env.GEMINI_MODEL,
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.0-flash',
].filter(Boolean);

let lastGeminiDiagnostic = {
  configured: false,
  lastStatus: 'not_called_yet',
  lastModel: MODEL_CANDIDATES[0] || 'gemini-2.5-flash',
  lastCheckedAt: null,
  lastExtractedCommands: [],
};

function getGeminiKey() {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'your_key_here' || key === 'your_gemini_api_key_here') {
    return '';
  }
  return key;
}

function isGeminiConfigured() {
  const ok = Boolean(getGeminiKey());
  lastGeminiDiagnostic.configured = ok;
  return ok;
}

function getGeminiDiagnostic() {
  return {
    ...lastGeminiDiagnostic,
    configured: isGeminiConfigured(),
  };
}

async function callGeminiOnce(endpoint, headers, body, signal) {
  return fetch(endpoint, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(body),
  });
}

function parseJsonSafe(rawText) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {}
    }
    return null;
  }
}

/**
 * Parses a full, messy conversational utterance and extracts clean canonical FlowQuote commands.
 * Never mutates prices/tax math — FlowQuote's local engine executes every extracted command deterministically.
 */
async function extractCommandsWithGemini({ utterance, draft, catalog = [], sellerStateName = 'Tamil Nadu' }) {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    lastGeminiDiagnostic = {
      configured: false,
      lastStatus: 'key_not_set',
      lastModel: MODEL_CANDIDATES[0] || 'gemini-2.5-flash',
      lastCheckedAt: new Date().toISOString(),
      lastExtractedCommands: [],
    };
    return { enabled: false, reason: 'key_not_set', isChatterOnly: false, commands: [], replyNote: '' };
  }

  const catalogCompact = (catalog || []).slice(0, 120).map((item) => ({
    name: item.name,
    unit: item.unit,
    aliases: item.aliases || '',
  }));

  const draftSummary = draft
    ? {
        customer: draft.customer,
        buyerGstin: draft.buyerGstin || '',
        buyerState: draft.buyerStateName || sellerStateName,
        gstMode: draft.gstMode,
        items: (draft.items || []).map((i) => ({
          name: i.name,
          qty: i.qty,
          unit: i.unit,
          rate: i.rate,
          discount: i.discount,
        })),
        pendingConfirmation: (draft.pendingConfirmations || []).length > 0
          ? {
              query: draft.pendingConfirmations[0].query,
              options: (draft.pendingConfirmations[0].alternatives || []).slice(0, 3).map((a) => a.item.name),
            }
          : null,
      }
    : null;

  const systemInstruction = [
    'You are the conversational command extractor for FlowQuote, a voice-first Indian B2B quotation counter app.',
    'The user speaks naturally in long, messy sentences—including fillers, pauses, profanity ("oh shit", "damn"), polite words ("please", "thank you", "bro", "sir"), self-corrections ("no wait", "actually make it 3"), or Tanglish/Hinglish phrases.',
    'Your job is to ignore ALL filler/chatter and extract ONLY the exact intended quotation command(s) in order, using the exact catalog product names and active draft items provided.',
    '',
    'Rules:',
    '1. If the user is only chatting, stalling, swearing, or thanking with NO quotation action, return {"isChatterOnly": true, "commands": [], "replyNote": ""}.',
    '2. Resolve self-corrections before outputting commands (e.g., "add 5 pumps, no wait make it 2" -> output ONLY "add 2 units of 3 HP Monoblock Pump Set").',
    '3. Resolve pronouns like "remove that one", "cut 4.2 from the wire", "delete the last item" using the active draft items.',
    '4. Always use exact product names from the provided catalog whenever a spoken item matches one. If the user asks for an item NOT in the catalog, still output "add <spoken item>" so the local app reports it is not in the catalog.',
    '5. Format each item in "commands" strictly using these canonical FlowQuote command patterns:',
    '   - Start quote: "create quotation for <Customer Name>"',
    '   - Rename buyer: "rename customer to <Customer Name>"',
    '   - Set buyer GSTIN: "buyer GST number is <15-char GSTIN>"',
    '   - Change state: "change state to <Indian State Name>"',
    '   - Tax mode: "remove GST" | "switch to IGST" | "with GST"',
    '   - Add item: "add <qty> <unit> of <exact catalog name>" (optionally append " with <pct>% discount")',
    '   - Subtract/cut qty: "cut <qty> <unit> from <exact draft item name>"',
    '   - Change qty: "change <exact draft item name> to <qty> <unit>"',
    '   - Change rate: "change <exact draft item name> rate to <rate>"',
    '   - Change discount: "change <exact draft item name> discount to <pct>%" or "discount <pct>% on all"',
    '   - Remove item: "remove <exact draft item name>"',
    '   - Pending choice: "yes" | "no" | "first one" | "second one" | "third one"',
    '   - Review / read back quote: "repeat"',
    '   - Confirm & generate PDF: "confirm"',
    '   - Clear / start over: "cancel"',
    '6. Keep "replyNote" super short (max 16 words) confirming what you understood. Never invent rupee totals or prices.',
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      isChatterOnly: { type: 'BOOLEAN' },
      commands: {
        type: 'ARRAY',
        items: { type: 'STRING' },
      },
      replyNote: { type: 'STRING' },
    },
    required: ['isChatterOnly', 'commands', 'replyNote'],
  };

  const userPayload = JSON.stringify({
    utterance,
    activeDraft: draftSummary,
    catalog: catalogCompact,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);

  try {
    for (const model of Array.from(new Set(MODEL_CANDIDATES))) {
      const baseEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

      const generationConfig = {
        temperature: 0.1,
        maxOutputTokens: 256,
        responseMimeType: 'application/json',
        responseSchema,
      };
      // Disable thinking tokens on 2.5 Flash models for fast counter latency (~350ms)
      if (model.includes('2.5')) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const payloadBody = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPayload }] }],
        generationConfig,
      };

      const authAttempts = apiKey.startsWith('AQ.')
        ? [
            { url: baseEndpoint, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey } },
            { url: baseEndpoint, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` } },
          ]
        : [
            { url: baseEndpoint, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey } },
          ];

      for (const attempt of authAttempts) {
        const res = await callGeminiOnce(attempt.url, attempt.headers, payloadBody, controller.signal);
        if (res.ok) {
          const data = await res.json();
          const rawText = (
            data?.candidates?.[0]?.content?.parts
              ?.map((p) => p.text || '')
              .join('')
              .trim() || ''
          );
          const parsed = parseJsonSafe(rawText);
          if (parsed && Array.isArray(parsed.commands)) {
            const cleanCmds = parsed.commands
              .map((c) => String(c || '').trim())
              .filter(Boolean);
            const isChatterOnly = Boolean(parsed.isChatterOnly) || cleanCmds.length === 0;
            const replyNote = String(parsed.replyNote || '').trim();

            lastGeminiDiagnostic = {
              configured: true,
              lastStatus: 'active_ok',
              lastModel: model,
              lastCheckedAt: new Date().toISOString(),
              lastExtractedCommands: cleanCmds,
            };

            return {
              enabled: true,
              reason: 'ok',
              isChatterOnly,
              commands: cleanCmds,
              replyNote,
            };
          }

          lastGeminiDiagnostic = {
            configured: true,
            lastStatus: 'invalid_json',
            lastModel: model,
            lastCheckedAt: new Date().toISOString(),
            lastExtractedCommands: [],
          };
        } else {
          lastGeminiDiagnostic = {
            configured: true,
            lastStatus: `http_${res.status}`,
            lastModel: model,
            lastCheckedAt: new Date().toISOString(),
            lastExtractedCommands: [],
          };
        }
      }
    }

    return {
      enabled: true,
      reason: lastGeminiDiagnostic.lastStatus,
      isChatterOnly: false,
      commands: [],
      replyNote: '',
    };
  } catch (err) {
    const reason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
    lastGeminiDiagnostic = {
      configured: true,
      lastStatus: reason,
      lastModel: MODEL_CANDIDATES[0] || 'gemini-2.5-flash',
      lastCheckedAt: new Date().toISOString(),
      lastExtractedCommands: [],
    };
    return { enabled: true, reason, isChatterOnly: false, commands: [], replyNote: '' };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  isGeminiConfigured,
  getGeminiDiagnostic,
  extractCommandsWithGemini,
  interpretCounterUtterance: extractCommandsWithGemini,
};
