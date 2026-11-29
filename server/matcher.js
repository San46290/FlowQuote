const Fuse = require('fuse.js');

const CONFIDENCE_AUTO = 0.85;
const CONFIDENCE_ASK = 0.60;

// Comprehensive filler, conversational, and command-verb stop words
// Ensures filler phrases like "Okay, do this", "Wait a second", "Um let me see" are NEVER treated as products!
const STOP_WORDS = new Set([
  // Greetings & fillers
  'hey', 'hi', 'hello', 'yo', 'um', 'umm', 'uh', 'uhh', 'er', 'erm', 'hm', 'hmm', 'ah', 'oh',
  'ok', 'okay', 'alright', 'allright', 'fine', 'sure', 'good', 'great', 'cool', 'nice', 'right',
  'well', 'so', 'now', 'then', 'actually', 'basically', 'literally', 'honestly', 'like', 'just',
  'really', 'very', 'maybe', 'probably', 'please', 'pls', 'thanks', 'thank', 'sorry', 'excuse',
  'wait', 'hold', 'sec', 'second', 'minute', 'moment', 'bro', 'sir', 'boss', 'buddy', 'man',
  // Pronouns & determiners
  'i', 'me', 'my', 'mine', 'we', 'us', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her',
  'it', 'its', 'they', 'them', 'their', 'there', 'here', 'this', 'that', 'thats', 'these', 'those',
  'a', 'an', 'the', 'some', 'any', 'all', 'each', 'every', 'other', 'another', 'such',
  // Auxiliary & generic conversational verbs
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'having',
  'do', 'does', 'did', 'done', 'doing', 'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must',
  'need', 'want', 'wants', 'wanted', 'let', 'lets', 'get', 'got', 'getting', 'go', 'going', 'went',
  'give', 'gives', 'given', 'put', 'take', 'taking', 'make', 'making', 'made', 'create', 'creating',
  'send', 'show', 'tell', 'telling', 'say', 'saying', 'said', 'talk', 'talking', 'speak', 'speaking',
  'think', 'thinking', 'know', 'check', 'checking', 'see', 'seeing', 'look', 'looking', 'try', 'trying',
  'use', 'using', 'work', 'working', 'help', 'start', 'open', 'keep', 'leave',
  // Prepositions, conjunctions & question words
  'for', 'of', 'to', 'in', 'on', 'at', 'by', 'from', 'with', 'without', 'into', 'onto', 'out', 'about',
  'and', 'or', 'but', 'if', 'as', 'than', 'because', 'while', 'when', 'where', 'why', 'how', 'who', 'which', 'what',
  'also', 'too', 'only', 'again', 'back', 'up', 'down', 'over', 'under', 'something', 'anything', 'everything', 'nothing', 'thing', 'things', 'stuff',
  // Quotation & command words
  'quotation', 'quote', 'estimate', 'bill', 'invoice', 'order', 'item', 'items', 'product', 'products', 'catalog', 'list',
  'add', 'adding', 'plus', 'include', 'including', 'extra', 'more',
  'remove', 'removing', 'delete', 'deleting', 'drop', 'dropping', 'skip',
  'change', 'changing', 'swap', 'replace', 'rename', 'renaming', 'update', 'updating', 'set', 'setting', 'instead',
  'cut', 'cutting', 'reduce', 'reducing', 'subtract', 'deduct', 'minus', 'less',
  'quantity', 'qty', 'units', 'unit', 'nos', 'no', 'pcs', 'pieces', 'piece', 'numbers', 'number',
  'metre', 'metres', 'meter', 'meters', 'm', 'long', 'length', 'size', 'roll', 'rolls', 'box', 'boxes', 'sets',
  'discount', 'off', 'percent', 'gst', 'igst', 'cgst', 'sgst', 'tax',
  'amount', 'rate', 'price', 'total', 'customer', 'buyer', 'party', 'name',
  'yes', 'yeah', 'yep', 'nope', 'nah', 'confirm', 'cancel', 'reset', 'clear', 'repeat', 'print', 'pdf',
]);

const GENERIC_SINGLE = new Set([
  'cable', 'wire', 'pump', 'motor', 'pipe', 'switch', 'socket', 'mcb', 'camera', 'bulb', 'conduit',
]);

const UNIT_WORDS = new Set([
  'unit', 'units', 'no', 'nos', 'number', 'numbers', 'pc', 'pcs', 'piece', 'pieces',
  'm', 'metre', 'metres', 'meter', 'meters', 'roll', 'rolls', 'box', 'boxes', 'set', 'sets',
  'length', 'lengths', 'quantity', 'qty',
]);

const SPEC_SUFFIXES = new Set([
  'hp', 'sqmm', 'mm', 'a', 'amp', 'amps', 'w', 'watt', 'watts', 'mp', 'inch', 'ch', 'channel', 'tb', 'way', 'module',
]);

function fixAsrMishearings(text) {
  return String(text || '')
    .replace(/\b(?:gsd|g\s*s\s*d|g\s*s\s*t)\b/gi, 'gst')
    .replace(/(\d+(?:\.\d+)?)\s*(?:square|sq\.?)\s*(?:metres?|meters?|mm|millimetres?|millimeters?)\b/gi, '$1 sqmm')
    .replace(/(\d+(?:\.\d+)?\s*(?:hp|h\.?p\.?))\s*(?:firm|form|pamp|bump|palm|farm|thumb|pump\s*set)\b/gi, '$1 pump')
    .replace(/\b(?:pamp|pumpset|pump-set)\b/gi, 'pump')
    .replace(/\b(?:mcp|mcv|m c b)\b/gi, 'mcb')
    .replace(/\b(?:kabul|cabel|table)\b(?=\s|$)/gi, 'cable')
    .replace(/\b(?:why\s+are|ware)\b(?=\s|$)/gi, 'wire')
    .replace(/\b(?:dom|doom)\s+(?:cam|camera)\b/gi, 'dome camera')
    .replace(/\b(?:swich|svitch)\b/gi, 'switch');
}

function normalizeText(text) {
  if (!text) return '';
  return fixAsrMishearings(text)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/(\d+(?:\.\d+)?)\s*h\.?p\.?\b/g, '$1hp')
    .replace(/(\d+(?:\.\d+)?)\s*horse(?:\s*power)?\b/g, '$1hp')
    .replace(/mm\s*sq\b/g, 'sqmm')
    .replace(/sq\.?\s*mm\b/g, 'sqmm')
    .replace(/(\d+(?:\.\d+)?)\s*sqmm\b/g, '$1sqmm')
    .replace(/(\d+(?:\.\d+)?)\s*mm\b/g, '$1mm')
    .replace(/(\d+(?:\.\d+)?)\s*amp(?:s|ere)?\b/g, '$1a')
    .replace(/[^a-z0-9.%\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function meaningfulTokens(normText) {
  return normText
    .split(/\s+/)
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t));
}

function extractNumericSpecs(normText) {
  return normText.match(/\b\d+(?:\.\d+)?(?:hp|sqmm|mm|a|w|mp|tb|ch|way|inch)\b/g) || [];
}

function createMatcher(catalog, learnedAliases = {}) {
  const learnedMap = { ...learnedAliases };

  function buildPrepared() {
    return catalog.map((row) => {
      const extra = Array.isArray(learnedMap[row.sku]) ? learnedMap[row.sku] : [];
      const aliasList = String(row.aliases || '')
        .split(',')
        .map((a) => normalizeText(a))
        .filter(Boolean);
      const learnedNorm = extra.map((a) => normalizeText(a)).filter(Boolean);
      const allAliases = Array.from(new Set([...aliasList, ...learnedNorm]));

      const normName = normalizeText(row.name);
      const allTokens = new Set([
        ...meaningfulTokens(normName),
        ...allAliases.flatMap((a) => meaningfulTokens(a)),
      ]);
      const specs = new Set([
        ...extractNumericSpecs(normName),
        ...allAliases.flatMap((a) => extractNumericSpecs(a)),
      ]);

      return {
        ...row,
        rate: Number(row.rate),
        gst_rate: Number(row.gst_rate),
        _normName: normName,
        _aliasesList: allAliases,
        _normAliases: allAliases.join(' '),
        _tokens: allTokens,
        _specs: specs,
      };
    });
  }

  let prepared = buildPrepared();
  let fuse = buildFuse(prepared);

  function buildFuse(list) {
    return new Fuse(list, {
      keys: [
        { name: '_normName', weight: 0.55 },
        { name: '_normAliases', weight: 0.45 },
      ],
      threshold: 0.48,
      includeScore: true,
      ignoreLocation: true,
    });
  }

  function learnAlias(sku, spokenPhrase) {
    const norm = normalizeText(spokenPhrase);
    if (!sku || !norm || meaningfulTokens(norm).length === 0) return false;
    if (!learnedMap[sku]) learnedMap[sku] = [];
    if (!learnedMap[sku].includes(norm)) {
      learnedMap[sku].push(norm);
      prepared = buildPrepared();
      fuse = buildFuse(prepared);
      return true;
    }
    return false;
  }

  function scoreCandidate(normQuery, qTokens, qSpecs, item, fuseScore) {
    if (item._normName === normQuery || item._aliasesList.includes(normQuery)) {
      if (qTokens.length === 1 && GENERIC_SINGLE.has(qTokens[0])) {
        return 0.78;
      }
      return 0.96;
    }

    let matchedTokens = 0;
    for (const qt of qTokens) {
      if (item._tokens.has(qt)) {
        matchedTokens += 1;
      } else {
        const stem = qt.replace(/(?:es|s)$/, '');
        if (stem.length >= 3 && item._tokens.has(stem)) {
          matchedTokens += 0.92;
        }
      }
    }
    const tokenCoverage = qTokens.length > 0 ? matchedTokens / qTokens.length : 0;

    let specPenalty = 0;
    let specMatch = false;
    if (qSpecs.length > 0) {
      for (const sp of qSpecs) {
        if (item._specs.has(sp)) specMatch = true;
        else specPenalty += 0.38;
      }
    }

    const fuseSim = fuseScore !== null ? Math.max(0, 1 - fuseScore) : 0;
    let score = tokenCoverage * 0.74 + fuseSim * 0.26;

    if (specMatch && tokenCoverage >= 0.8) score = Math.max(score, 0.91);
    score = Math.max(0, Math.min(0.99, score - specPenalty));

    if (qTokens.length === 1 && qSpecs.length === 0 && score > 0.82) score = 0.78;
    return Number(score.toFixed(3));
  }

  function matchItem(query) {
    const norm = normalizeText(query);
    const qTokens = meaningfulTokens(norm);

    if (!norm || qTokens.length === 0) {
      return { status: 'not_found', item: null, confidence: 0, alternatives: [], needs_review: false };
    }

    const qSpecs = extractNumericSpecs(norm);
    const fuseResults = fuse.search(norm, { limit: 8 });
    const fuseMap = new Map(fuseResults.map((r) => [r.item.sku, r.score]));

    const scored = prepared
      .map((row) => {
        const fScore = fuseMap.has(row.sku) ? fuseMap.get(row.sku) : null;
        const confidence = scoreCandidate(norm, qTokens, qSpecs, row, fScore);
        const { _normName, _aliasesList, _normAliases, _tokens, _specs, ...cleanItem } = row;
        return { item: cleanItem, confidence };
      })
      .filter((x) => x.confidence >= 0.40)
      .sort((a, b) => b.confidence - a.confidence);

    if (scored.length === 0 || scored[0].confidence < CONFIDENCE_ASK) {
      return {
        status: 'not_found',
        item: null,
        confidence: scored[0] ? scored[0].confidence : 0,
        alternatives: scored.slice(0, 3),
        needs_review: false,
      };
    }

    const top = scored[0];
    const second = scored[1];
    const closeTie = second && (top.confidence - second.confidence) < 0.06 && top.confidence < 0.92;

    if (top.confidence > CONFIDENCE_AUTO && !closeTie) {
      return {
        status: 'auto',
        item: top.item,
        confidence: top.confidence,
        alternatives: scored.slice(0, 3),
        needs_review: false,
      };
    }

    return {
      status: 'confirm',
      item: top.item,
      confidence: top.confidence,
      alternatives: scored.slice(0, 3),
      needs_review: true,
    };
  }

  function extractProductsFromSpeech(normalizedSentence) {
    const tokens = normalizedSentence.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];

    const candidates = [];
    for (let i = 0; i < tokens.length; i++) {
      if (STOP_WORDS.has(tokens[i]) || /^\d+(?:\.\d+)?%?$/.test(tokens[i])) continue;
      for (let len = 1; len <= 4 && i + len <= tokens.length; len++) {
        const end = i + len - 1;
        if (STOP_WORDS.has(tokens[end])) continue;
        const slice = tokens.slice(i, i + len);
        if (slice.some((t) => t.endsWith('%'))) continue;

        const phrase = slice.join(' ');
        const m = matchItem(phrase);
        if (m.status === 'auto' || m.status === 'confirm') {
          candidates.push({
            start: i,
            end,
            len,
            phrase,
            match: m,
            rankScore: m.confidence + len * 0.04,
          });
        }
      }
    }

    candidates.sort((a, b) => b.rankScore - a.rankScore);
    const chosen = [];
    const used = new Set();
    for (const c of candidates) {
      let overlaps = false;
      for (let k = c.start; k <= c.end; k++) {
        if (used.has(k)) { overlaps = true; break; }
      }
      if (!overlaps) {
        chosen.push(c);
        for (let k = c.start; k <= c.end; k++) used.add(k);
      }
    }

    chosen.sort((a, b) => a.start - b.start);

    return chosen.map((c, idx) => {
      const leftBound = idx === 0 ? 0 : chosen[idx - 1].end + 1;
      const rightBound = idx === chosen.length - 1 ? tokens.length - 1 : chosen[idx + 1].start - 1;

      let qty = 1;
      let qtyExplicit = false;
      let unit = c.match.item ? c.match.item.unit : '';
      let discount = 0;
      let discountExplicit = false;

      function findSlotsInRange(from, to) {
        let foundQty = null;
        let foundUnit = '';
        let foundDisc = null;

        for (let k = from; k <= to; k++) {
          const tok = tokens[k];
          const next = tokens[k + 1] || '';
          const next2 = tokens[k + 2] || '';
          const prev = tokens[k - 1] || '';

          if (/^\d+(?:\.\d+)?%$/.test(tok)) {
            foundDisc = Number(tok.slice(0, -1));
            continue;
          }
          if (/^\d+(?:\.\d+)?$/.test(tok) && (next === 'percent' || next === 'off' || next === 'discount')) {
            foundDisc = Number(tok);
            continue;
          }
          if ((prev === 'discount' || prev === 'off') && /^\d+(?:\.\d+)?$/.test(tok)) {
            foundDisc = Number(tok);
            continue;
          }

          if (/^\d+(?:\.\d+)?$/.test(tok)) {
            if (next === 'percent' || next === 'off' || next === 'discount' || SPEC_SUFFIXES.has(next)) {
              continue;
            }
            if (UNIT_WORDS.has(next) || UNIT_WORDS.has(prev)) {
              foundQty = Number(tok);
              if (UNIT_WORDS.has(next) && next !== 'quantity' && next !== 'qty') foundUnit = next;
            } else if (foundQty === null && next2 !== 'discount') {
              foundQty = Number(tok);
            }
          }
        }
        return { foundQty, foundUnit, foundDisc };
      }

      const before = findSlotsInRange(Math.max(leftBound, c.start - 5), c.start - 1);
      const after = findSlotsInRange(c.end + 1, Math.min(rightBound, c.end + 10));

      if (before.foundQty !== null) {
        qty = before.foundQty;
        qtyExplicit = true;
        if (before.foundUnit) unit = before.foundUnit;
      } else if (after.foundQty !== null) {
        qty = after.foundQty;
        qtyExplicit = true;
        if (after.foundUnit) unit = after.foundUnit;
      }

      if (after.foundDisc !== null) { discount = after.foundDisc; discountExplicit = true; }
      else if (before.foundDisc !== null) { discount = before.foundDisc; discountExplicit = true; }

      return { query: c.phrase, qty, qtyExplicit, unit, discount, discountExplicit, match: c.match };
    });
  }

  return {
    matchItem,
    extractProductsFromSpeech,
    learnAlias,
    getLearnedAliases: () => learnedMap,
    get catalog() { return prepared; },
  };
}

module.exports = {
  createMatcher,
  normalizeText,
  fixAsrMishearings,
  meaningfulTokens,
  CONFIDENCE_AUTO,
  CONFIDENCE_ASK,
  STOP_WORDS,
};
