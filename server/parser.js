const { fixAsrMishearings, normalizeText, STOP_WORDS } = require('./matcher');
const { detectIndianState } = require('./states');

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, twentyfive: 25, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

function isNewQuoteIntent(rawText) {
  const lower = String(rawText || '').toLowerCase().trim();
  return /\b(?:create|make|prepare|new|start|generate)\s+(?:me\s+)?(?:a\s+|an\s+|new\s+)?(?:quotation|quote|estimate|bill)\b/.test(lower) ||
    /^(?:quotation|quote|estimate|bill)\s+for\b/.test(lower);
}

function isFillerOnlyChatter(rawText) {
  const lower = fixAsrMishearings(String(rawText || '')).toLowerCase().trim();
  if (/\b(?:confirm|cancel|start\s+over|reset|clear|repeat|review|read\s+again|read\s+it|gst|gstin|igst|cgst|sgst|state|yes|yeah|yep|no|nope|first|second|third|1st|2nd|3rd|option\s*[123])\b/.test(lower)) {
    return false;
  }
  if (detectIndianState(lower)) return false;
  if (/\b(?:quotation|quote|estimate|bill)\s+for\s+[a-z]{2,}/i.test(lower) || /\brename\b/.test(lower)) {
    return false;
  }
  const norm = normalizeText(replaceNumberWords(lower));
  const remaining = norm
    .split(/\s+/)
    .filter((t) => t && !STOP_WORDS.has(t));
  return remaining.length === 0;
}

function applyCorrections(text) {
  let out = String(text || '');
  out = out.replace(/\bnot\s+[^,.;]+?(?:,|\bbut\b)\s*/gi, '');

  const markers = /\b(?:(?:no[\s,]+){2,}(?:wait[\s,]*)?|no\s+wait|sorry|i\s+mean|actually)\b[,\s]*/i;
  if (markers.test(out)) {
    const parts = out.split(markers);
    let rebuilt = parts[0];
    for (let i = 1; i < parts.length; i++) {
      let nextPart = parts[i].trim();
      nextPart = nextPart.replace(/^(?:it'?s\s+going\s+to\s+be|it\s+is|make\s+it|change\s+it\s+to|give\s+me)\s+/i, '').trim();

      if (/^\d+(?:\.\d+)?\s*(?:hp|h\.p\.|sq\s*mm|mm|amp|a|w|watt|mp|inch)\b/i.test(nextPart)) {
        rebuilt = rebuilt.replace(/\d+(?:\.\d+)?\s*(?:hp|h\.p\.|sq\s*mm|mm|amp|a|w|watt|mp|inch)(?:\s+\w+){0,3}\s*$/i, '');
      } else if (/^\d+\b/.test(nextPart) || Object.keys(NUMBER_WORDS).some((w) => nextPart.toLowerCase().startsWith(w + ' '))) {
        rebuilt = rebuilt.replace(/(?:\d+|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b)\s*(?:units?|nos?|pcs?|m|metres?|meters?|quantity|qty)?(?:\s+of)?(?:\s+[a-z0-9.\s]{0,20})?$/i, '');
      } else {
        rebuilt = rebuilt.replace(/(?:,|\band\b|\bplus\b)[^,]*$/i, ' ');
      }
      rebuilt = (rebuilt.trim() + ' ' + nextPart).trim();
    }
    out = rebuilt;
  }
  return out;
}

function replaceNumberWords(text) {
  return String(text || '').replace(/\b([a-z]+)\b/gi, (match, word) => {
    const lower = word.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, lower)) {
      return String(NUMBER_WORDS[lower]);
    }
    return match;
  });
}

function detectGstMode(text, sellerStateCode = '33') {
  const lower = fixAsrMishearings(text || '').toLowerCase();
  if (/\b(?:without\s+gst|no\s+gst|exclude\s+gst|remove\s+(?:the\s+)?gst)\b/.test(lower)) return 'without_gst';
  if (/\b(?:igst|outside\s+state|inter\s*-?\s*state|other\s+state)\b/.test(lower)) return 'igst';
  const st = detectIndianState(lower);
  if (st) {
    return st.code === String(sellerStateCode) ? 'intra' : 'igst';
  }
  return 'intra';
}

function extractCustomer(rawText) {
  const custRe = /\b(?:(?:i\s+need\s+to\s+|i\s+want\s+to\s+)?(?:create|make|prepare|new|start)\s+(?:me\s+)?(?:a\s+|an\s+)?)?(?:quotation|quote|estimate|bill)\s+for\s+(.+?)(?=(?:\s*[:.,;?]|\s+\b(?:and\s+they|they\s+are|who\s+are|who\s+is|from\s+|add\s+|with\s+|without\s+)\b|\s+\d+\s*(?:units?|nos?|pcs?|m|metres?|meters?|rolls?|sets?|boxes?|quantity|qty)\b|$))/i;
  const custMatch = String(rawText || '').match(custRe);
  if (!custMatch) return { customer: null, remaining: String(rawText || '') };

  const rawCust = custMatch[1].trim();
  let customer = null;
  if (rawCust && !/^(?:a|an|the)$/i.test(rawCust)) {
    customer = rawCust
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  let remaining = String(rawText || '')
    .replace(custMatch[0], ' ')
    .replace(/^\s*(?:and\s+)?(?:they\s+are\s+|he\s+is\s+|she\s+is\s+)?from\s+[a-z\s]{2,30}(?=[.,;?!]|$)/i, ' ')
    .replace(/^\s*[:.,;\-]+\s*/, '')
    .trim();
  return { customer, remaining };
}

function extractUnknownNounPhrase(rawText) {
  const norm = normalizeText(replaceNumberWords(rawText));
  const words = norm
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w) && !/^\d+(?:\.\d+)?%?$/.test(w));
  return words.join(' ').trim();
}

function prepareNormalizedSpeech(rawText) {
  const corrected = applyCorrections(fixAsrMishearings(rawText || ''));
  const numbered = replaceNumberWords(corrected);
  return normalizeText(numbered);
}


function extractBuyerGstin(rawText) {
  const s = String(rawText || '');
  // Match explicit cue: "buyer gst number is ...", "gstin ...", "gst no ..."
  const cueMatch = s.match(/\b(?:buyer\s+)?(?:gstin|gst\s*(?:number|no\.?|id)?)\s*(?:is|to|as|:)?\s*([a-z0-9\s-]{10,28})/i);
  if (cueMatch) {
    const compact = cueMatch[1].replace(/[^a-z0-9]/gi, '').toUpperCase();
    // Standard Indian GSTIN is 15 chars: 2 digits + 5 letters + 4 digits + 1 letter + 1 alnum + Z + 1 alnum
    const strict15 = compact.match(/\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]/);
    if (strict15) return { gstin: strict15[0], rawMatch: cueMatch[0] };
    // Allow partial/test alphanumeric GSTIN (10-15 chars starting with 2 digits)
    const relaxed = compact.match(/^\d{2}[A-Z0-9]{8,13}/);
    if (relaxed) return { gstin: relaxed[0].slice(0, 15), rawMatch: cueMatch[0] };
  }
  // Standalone 15-char valid GSTIN anywhere in text
  const standalone = s.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/);
  if (standalone) return { gstin: standalone[0], rawMatch: standalone[0] };
  return null;
}

module.exports = {
  isNewQuoteIntent,
  isFillerOnlyChatter,
  applyCorrections,
  replaceNumberWords,
  detectGstMode,
  extractCustomer,
  extractUnknownNounPhrase,
  prepareNormalizedSpeech,
  extractBuyerGstin,
};
