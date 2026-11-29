const Fuse = require('fuse.js');
const { round2 } = require('./gst');
const {
  replaceNumberWords,
  prepareNormalizedSpeech,
  extractUnknownNounPhrase,
  extractBuyerGstin,
} = require('./parser');
const { fixAsrMishearings } = require('./matcher');
const { detectIndianState, findStateByCode } = require('./states');

function findDraftItemIndex(draftItems, phrase) {
  if (!draftItems || draftItems.length === 0) return -1;
  if (!phrase || !phrase.trim()) return draftItems.length - 1;
  const fuse = new Fuse(draftItems, {
    keys: ['name', 'sku', 'aliases', 'originalQuery'],
    threshold: 0.5,
    includeScore: true,
  });
  const res = fuse.search(fixAsrMishearings(phrase).trim());
  if (res.length > 0) return res[0].refIndex;
  return -1;
}

function findSameCategoryIndex(draftItems, sku) {
  if (!draftItems || draftItems.length === 0) return -1;
  const prefix = String(sku || '').split('-')[0];
  if (prefix) {
    const idx = draftItems.findIndex((i) => String(i.sku || '').startsWith(prefix + '-'));
    if (idx !== -1) return idx;
  }
  return draftItems.length - 1;
}

function titleCase(str) {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function addOrMergeItem(draft, newItem) {
  const existingIdx = draft.items.findIndex((i) => i.sku === newItem.sku);
  if (existingIdx !== -1) {
    const existing = draft.items[existingIdx];
    existing.qty = round2(Number(existing.qty) + Number(newItem.qty));
    if (newItem.discount > 0 && existing.discount === 0) {
      existing.discount = newItem.discount;
    }
    return { merged: true, index: existingIdx, item: existing };
  }
  draft.items.push({
    ...newItem,
    qty: round2(Number(newItem.qty) || 1),
  });
  return { merged: false, index: draft.items.length - 1, item: draft.items[draft.items.length - 1] };
}

function splitCompoundClauses(rawText) {
  const s = String(rawText || '').trim();
  const parts = s.split(/\s*(?:[.;](?=\s|$)|(?:,?\s*\b(?:and|then)\b\s+))(?=(?:please\s+)?(?:can\s+you\s+)?(?:add|remove|delete|drop|cut|reduce|subtract|deduct|minus|rename|change|set|make|update|swap|replace)\b)/i);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function executeSingleClause(clauseRaw, draft, matcher, state) {
  const raw = fixAsrMishearings(clauseRaw.trim());
  const cleaned = replaceNumberWords(raw.toLowerCase());
  const norm = prepareNormalizedSpeech(raw);



  // 0.25 BUYER GST NUMBER / GSTIN COMMAND (e.g., "buyer GST number is 29ABCDE1234F1Z5", "GSTIN 33AABCU9603R1ZM")
  const gstinHit = extractBuyerGstin(raw);
  if (gstinHit) {
    draft.buyerGstin = gstinHit.gstin;
    const statePrefix = gstinHit.gstin.slice(0, 2);
    const matchedState = findStateByCode(statePrefix);
    if (matchedState) {
      const sellerCode = String(draft.sellerStateCode || '33');
      draft.buyerStateCode = matchedState.code;
      draft.buyerStateName = matchedState.name;
      if (draft.gstMode !== 'without_gst') {
        draft.gstMode = matchedState.code === sellerCode ? 'intra' : 'igst';
      }
      state.changes.push(`buyer GSTIN set to ${gstinHit.gstin} (${matchedState.name})`);
    } else {
      state.changes.push(`buyer GSTIN set to ${gstinHit.gstin}`);
    }
    const afterGstin = raw.replace(gstinHit.rawMatch, ' ').replace(/[^a-z0-9\s]/gi, ' ').trim();
    if (!afterGstin || /^(?:add|set|change|update|enter|put|my|the|buyer|customer|please|ok|okay)$/i.test(afterGstin)) {
      return;
    }
  }

  // 0.5 INDIAN STATE CHANGE (e.g., "change state to Karnataka", "state is Kerala", "buyer from Maharashtra")
  const detectedState = detectIndianState(cleaned);
  if (detectedState && /\b(?:state|from|to|in|buyer|customer|switch|change|set|make|is)\b/.test(cleaned)) {
    const sellerCode = String(draft.sellerStateCode || '33');
    draft.buyerStateCode = detectedState.code;
    draft.buyerStateName = detectedState.name;
    if (draft.gstMode !== 'without_gst') {
      draft.gstMode = detectedState.code === sellerCode ? 'intra' : 'igst';
    }
    const modeLabel = draft.gstMode === 'without_gst' ? 'Without GST' : draft.gstMode === 'igst' ? 'IGST' : 'CGST + SGST';
    state.changes.push(`state set to ${detectedState.name} (${modeLabel})`);
    const strippedState = cleaned
      .replace(new RegExp(`\\b(?:change|set|switch|make|update)?\\s*(?:the\\s+)?(?:buyer\\s+|customer\\s+)?(?:state|place\\s+of\\s+supply)?\\s*(?:is|to|from|in)?\\s*${detectedState.name.toLowerCase()}\\b`, 'gi'), ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!strippedState || /^(?:please|ok|okay|thanks|the|a|an|state|to|from|is)$/.test(strippedState)) {
      return;
    }
  }

  // 1. TAX MODE CHANGES FIRST
  let taxChanged = false;
  if (/\b(?:without\s+gst|no\s+gst|exclude\s+gst|remove\s+(?:the\s+)?gst|delete\s+(?:the\s+)?gst)\b/.test(cleaned)) {
    draft.gstMode = 'without_gst';
    state.changes.push('removed GST');
    taxChanged = true;
  } else if (/\b(?:igst|outside\s+state|inter\s*-?\s*state)\b/.test(cleaned)) {
    draft.gstMode = 'igst';
    state.changes.push('switched tax to IGST');
    taxChanged = true;
  } else if (/\b(?:with\s+gst|include\s+(?:the\s+)?gst|add\s+(?:the\s+)?gst|cgst|sgst|intra\s*-?\s*state)\b/.test(cleaned)) {
    draft.gstMode = 'intra';
    state.changes.push('switched tax to CGST + SGST');
    taxChanged = true;
  }

  const cleanedNoTax = cleaned
    .replace(/\b(?:without|no|exclude|remove|delete|with|include|add)?\s*(?:the\s+)?(?:gst|igst|cgst|sgst|tax)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (taxChanged && (!cleanedNoTax || /^(?:the|a|an|please|ok|okay|yes|no)$/.test(cleanedNoTax))) {
    return;
  }

  // 2. RENAME
  const renameMatch = raw.match(/\b(?:rename|change\s+(?:the\s+)?(?:customer|buyer|party|name))\s+(?:(?:the\s+)?(?:customer|buyer|party|quotation|quote|name)\s+)?(?:to|as)\s+([^.,;?]+)/i);
  if (renameMatch) {
    draft.customer = titleCase(renameMatch[1]);
    state.changes.push(`renamed customer to ${draft.customer}`);
    return;
  }

  // 3. QUANTITY SUBTRACTION / CUT MATH
  const hasCutVerb = /\b(?:cut|reduce|subtract|deduct|minus|less)\b/.test(cleanedNoTax) ||
    (/\b(?:remove|take\s+out)\b/.test(cleanedNoTax) && /\b\d+(?:\.\d+)?\s*(?:m|metres?|meters?|units?|nos?|pcs?|quantity|qty)?\s*(?:from|of|off)\b/.test(cleanedNoTax));

  if (hasCutVerb && draft.items.length > 0) {
    const cutNumMatches = [...cleanedNoTax.matchAll(/(\d+(?:\.\d+)?)\s*(?!hp\b|h\.?p\.?\b|sq\s*mm\b|sqmm\b|mm\b|amp\b|a\b|w\b|watt\b|mp\b|inch\b|%)(m|metres?|meters?|units?|nos?|pcs?|quantity|qty)?\b/gi)];
    if (cutNumMatches.length > 0) {
      const cutQty = Number(cutNumMatches[0][1]);
      if (cutQty > 0) {
        const extracted = matcher ? matcher.extractProductsFromSpeech(norm) : [];
        let idx = -1;
        if (extracted.length > 0) {
          idx = draft.items.findIndex((i) => i.sku === extracted[0].match.item.sku);
          if (idx === -1) idx = findSameCategoryIndex(draft.items, extracted[0].match.item.sku);
        }
        if (idx === -1) {
          const targetPhrase = (cleanedNoTax.match(/(?:from|of|reduce|deduct|cut|minus)\s+(?:the\s+|this\s+)?(?:quantity\s+of\s+)?([a-z\s]+)$/) || [])[1] || '';
          idx = findDraftItemIndex(draft.items, targetPhrase);
        }
        if (idx !== -1) {
          const item = draft.items[idx];
          const prevQty = Number(item.qty);
          const newQty = round2(prevQty - cutQty);
          if (newQty <= 0) {
            draft.items.splice(idx, 1);
            state.changeType = 'removed';
            state.changes.push(`removed ${item.name} (${prevQty} - ${cutQty} = 0)`);
          } else {
            item.qty = newQty;
            state.changedIndex = idx;
            state.changeType = 'updated';
            state.changes.push(`cut ${cutQty} ${item.unit} from ${item.name} (${prevQty} → ${newQty} ${item.unit})`);
          }
          return;
        }
      }
    }
  }

  // 4. REMOVE WHOLE ITEM
  const removeMatch = cleanedNoTax.match(/\b(?:remove|delete|drop)\s+(?:the\s+|a\s+|an\s+)?(.+)$/);
  if (removeMatch) {
    const target = removeMatch[1].replace(/[.?]+$/, '').trim();
    const isPronounTarget = /^(?:that|it|this|that\s+one|this\s+one|last|last\s+one|last\s+item|previous|previous\s+item|that\s+word)$/i.test(target);
    const idx = isPronounTarget ? (draft.items.length - 1) : findDraftItemIndex(draft.items, target);
    if (idx !== -1) {
      const removed = draft.items.splice(idx, 1)[0];
      state.changeType = 'removed';
      state.changes.push(`removed ${removed.name}`);
    } else {
      const cleanTarget = extractUnknownNounPhrase(target);
      if (cleanTarget) state.notFound.push(cleanTarget);
    }
    return;
  }

  const hasAddVerb = /\b(?:add|also\s+add|plus|include|extra|more|another)\b/.test(cleanedNoTax) && !/\b(?:change|rename|remove|delete|drop)\b/.test(cleanedNoTax);
  const hasChangeVerb = /\b(?:change|make|set|update|swap|replace|discount|rate|price|amount)\b/.test(cleanedNoTax);
  const extracted = matcher ? matcher.extractProductsFromSpeech(norm) : [];

  // 5. ADD
  if (hasAddVerb) {
    if (extracted.length > 0) {
      for (const ext of extracted) {
        const m = ext.match;
        if (m.status === 'auto') {
          const res = addOrMergeItem(draft, {
            ...m.item,
            qty: ext.qty,
            discount: ext.discount || 0,
            originalQuery: ext.query,
            confidence: m.confidence,
            alternatives: m.alternatives,
            needs_review: false,
          });
          state.changedIndex = res.index;
          state.changeType = res.merged ? 'updated' : 'added';
          state.changes.push(
            res.merged
              ? `increased ${res.item.name} to ${res.item.qty} ${res.item.unit}`
              : `added ${res.item.qty} ${res.item.unit} ${res.item.name}`
          );
        } else if (m.status === 'confirm') {
          draft.pendingConfirmations = draft.pendingConfirmations || [];
          draft.pendingConfirmations.push({
            query: ext.query,
            qty: ext.qty,
            unit: ext.unit || m.item.unit,
            discount: ext.discount || 0,
            confidence: m.confidence,
            alternatives: m.alternatives,
          });
          state.asked.push(`${m.item.name} (${ext.qty} ${ext.unit || m.item.unit})`);
        }
      }
    } else if (!taxChanged) {
      const unknown = extractUnknownNounPhrase(raw);
      if (unknown) state.notFound.push(unknown);
    }
    return;
  }

  // 6. CHANGE
  if (hasChangeVerb && draft.items.length > 0) {
    let didChange = false;

    const rateMatch = cleanedNoTax.match(/(?:change|set|make|update)\s+(?:the\s+)?(?:(.+?)\s+)?(?:rate|price|amount)\s+(?:to\s+)?(?:rs\.?|rupees?)?\s*(\d+(?:\.\d+)?)/);
    if (rateMatch) {
      const idx = findDraftItemIndex(draft.items, rateMatch[1] || '');
      const newRate = Number(rateMatch[2]);
      if (idx !== -1 && newRate > 0) {
        draft.items[idx].rate = newRate;
        state.changedIndex = idx;
        state.changes.push(`changed ${draft.items[idx].name} rate to ₹${newRate}`);
        didChange = true;
      }
    }

    const allDiscMatch =
      cleanedNoTax.match(/(?:discount|off)\s+(?:to\s+|of\s+)?(\d+(?:\.\d+)?)\s*(?:%|percent)?\s+(?:on|for)\s+(?:all|everything)/) ||
      cleanedNoTax.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:discount|off)\s+(?:on|for)\s+(?:all|everything)/);
    if (allDiscMatch) {
      const pct = Number(allDiscMatch[1]);
      draft.items.forEach((i) => { i.discount = pct; });
      state.changes.push(`changed discount to ${pct}% on all items`);
      didChange = true;
    } else {
      const discMatch =
        cleanedNoTax.match(/(?:change|set|make|update)?\s*(?:the\s+)?(?:(.+?)\s+)?(?:discount|off)\s+(?:to\s+|of\s+)?(\d+(?:\.\d+)?)\s*(?:%|percent)?(?:\s+(?:on|for)\s+(?:the\s+)?([^.,;?]+))?/) ||
        cleanedNoTax.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:discount|off)?(?:\s+(?:on|for)\s+(?:the\s+)?([^.,;?]+))?/);
      if (discMatch && !rateMatch) {
        const pct = Number(discMatch[2] ?? discMatch[1]);
        const phrase = (discMatch[3] || discMatch[1] || '').replace(/\d+(?:\.\d+)?/, '').trim();
        const idx = findDraftItemIndex(draft.items, phrase);
        if (idx !== -1 && !Number.isNaN(pct)) {
          draft.items[idx].discount = pct;
          state.changedIndex = idx;
          state.changes.push(`changed ${draft.items[idx].name} discount to ${pct}%`);
          didChange = true;
        }
      }
    }

    if (extracted.length > 0 && !rateMatch) {
      const targetExt = extracted[extracted.length - 1];
      const m = targetExt.match;
      const existingIdx = draft.items.findIndex((i) => i.sku === m.item.sku);

      if (existingIdx !== -1 && targetExt.qtyExplicit) {
        draft.items[existingIdx].qty = round2(targetExt.qty);
        state.changedIndex = existingIdx;
        state.changes.push(`changed ${draft.items[existingIdx].name} to ${draft.items[existingIdx].qty} ${draft.items[existingIdx].unit}`);
        didChange = true;
      } else if (m.status === 'auto' && existingIdx === -1) {
        const oldIdx = extracted.length > 1
          ? draft.items.findIndex((i) => i.sku === extracted[0].match.item.sku)
          : findSameCategoryIndex(draft.items, m.item.sku);
        const idx = oldIdx !== -1 ? oldIdx : draft.items.length - 1;
        const prev = draft.items[idx];
        draft.items[idx] = {
          ...m.item,
          qty: targetExt.qtyExplicit ? round2(targetExt.qty) : prev.qty,
          discount: targetExt.discountExplicit ? targetExt.discount : prev.discount,
          originalQuery: targetExt.query,
          confidence: m.confidence,
          alternatives: m.alternatives,
          needs_review: false,
        };
        state.changedIndex = idx;
        state.changeType = 'swapped';
        state.changes.push(`changed to ${m.item.name}`);
        didChange = true;
      }
    }

    if (!didChange) {
      const qtyOnly =
        cleanedNoTax.match(/(?:change|set|make|update)\s+(?:the\s+)?(?:quantity|qty)\s+(?:to\s+)?(\d+(?:\.\d+)?)/) ||
        cleanedNoTax.match(/(?:change|set|make|update)\s+(?:the\s+)?(.+?)\s+(?:to\s+)?(\d+(?:\.\d+)?)\s*(?:units?|nos?|pcs?|m|metres?|meters?|quantity|qty)?$/);
      if (qtyOnly) {
        if (qtyOnly.length === 2) {
          const idx = draft.items.length - 1;
          draft.items[idx].qty = round2(Number(qtyOnly[1]));
          state.changedIndex = idx;
          state.changes.push(`changed ${draft.items[idx].name} quantity to ${draft.items[idx].qty}`);
          didChange = true;
        } else if (!/\b(?:rate|price|amount|%|percent|discount|off)\b/.test(qtyOnly[0])) {
          const idx = findDraftItemIndex(draft.items, qtyOnly[1]);
          if (idx !== -1) {
            draft.items[idx].qty = round2(Number(qtyOnly[2]));
            state.changedIndex = idx;
            state.changes.push(`changed ${draft.items[idx].name} to ${draft.items[idx].qty} ${draft.items[idx].unit}`);
            didChange = true;
          }
        }
      }
    }

    if (didChange) return;
  }

  // 7. Fallback: product mentioned naturally
  if (extracted.length > 0) {
    for (const ext of extracted) {
      const m = ext.match;
      if (m.status === 'auto') {
        const res = addOrMergeItem(draft, {
          ...m.item,
          qty: ext.qty,
          discount: ext.discount || 0,
          originalQuery: ext.query,
          confidence: m.confidence,
          alternatives: m.alternatives,
          needs_review: false,
        });
        state.changedIndex = res.index;
        state.changeType = res.merged ? 'updated' : 'added';
        state.changes.push(
          res.merged
            ? `increased ${res.item.name} to ${res.item.qty} ${res.item.unit}`
            : `added ${res.item.qty} ${res.item.unit} ${res.item.name}`
        );
      } else if (m.status === 'confirm') {
        draft.pendingConfirmations = draft.pendingConfirmations || [];
        draft.pendingConfirmations.push({
          query: ext.query,
          qty: ext.qty,
          unit: ext.unit || m.item.unit,
          discount: ext.discount || 0,
          confidence: m.confidence,
          alternatives: m.alternatives,
        });
        state.asked.push(`${m.item.name} (${ext.qty} ${ext.unit || m.item.unit})`);
      }
    }
    return;
  }

  if (!taxChanged) {
    const unknown = extractUnknownNounPhrase(raw);
    if (unknown) state.notFound.push(unknown);
  }
}

function handleCommand(rawText, draft, matcher, onLearnAlias = null) {
  const raw = fixAsrMishearings(String(rawText || '').trim());
  const cleaned = replaceNumberWords(raw.toLowerCase());
  const pendingIdx = (draft.pendingConfirmations || []).length > 0 ? 0 : -1;

  if (pendingIdx !== -1) {
    const pending = draft.pendingConfirmations[0];

    if (/^(?:no|nope|nah|cancel\s+that|skip|not\s+that|none)\b/.test(cleaned)) {
      draft.pendingConfirmations.shift();
      return { action: 'updated', changeType: 'rejected', message: `Skipped "${pending.query}".` };
    }

    let chosenIdx = -1;
    if (/^(?:yes|yeah|yep|correct|right|that\s+one|add\s+it|first|1st|option\s*1|number\s*1)\b/.test(cleaned)) {
      chosenIdx = 0;
    } else if (/\b(?:second|2nd|option\s*2|number\s*2)\b/.test(cleaned)) {
      chosenIdx = 1;
    } else if (/\b(?:third|3rd|option\s*3|number\s*3)\b/.test(cleaned)) {
      chosenIdx = 2;
    }

    if (chosenIdx !== -1 && pending.alternatives[chosenIdx]) {
      const chosen = pending.alternatives[chosenIdx];
      draft.pendingConfirmations.shift();

      const res = addOrMergeItem(draft, {
        ...chosen.item,
        qty: pending.qty,
        discount: pending.discount || 0,
        originalQuery: pending.query,
        confidence: chosen.confidence,
        alternatives: pending.alternatives,
        needs_review: false,
      });

      let learned = null;
      if (matcher && matcher.learnAlias(chosen.item.sku, pending.query)) {
        if (typeof onLearnAlias === 'function') onLearnAlias(chosen.item.sku, pending.query);
        learned = { phrase: pending.query, product: chosen.item.name };
      }

      return {
        action: 'updated',
        changeType: res.merged ? 'updated' : 'added',
        changedIndex: res.index,
        learned,
        message: res.merged
          ? `Updated ${res.item.name} to ${res.item.qty} ${res.item.unit}.`
          : `Added ${res.item.qty} ${res.item.unit} ${res.item.name}.`,
      };
    }
  }

  if (/\b(?:yes|yeah|yep|confirm|generate|create\s+pdf|looks\s+good|proceed|ok\s+confirm|done|print\s+it)\b/.test(cleaned) && cleaned.split(/\s+/).length <= 6) {
    if (draft.items.length === 0) {
      return {
        action: 'conversational',
        changeType: 'none',
        message: 'No products in the quotation yet. Say "add" followed by a product name.',
      };
    }
    return { action: 'confirm', changeType: 'confirm', message: 'Generating quotation PDF.' };
  }

  if (/\b(?:cancel|start\s+over|reset|clear|discard|new\s+quote)\b/.test(cleaned)) {
    return { action: 'cancel', changeType: 'cancel', message: 'Quotation cleared.' };
  }

  if (/\b(?:repeat|read\s+again|say\s+again|read\s+back|read\s+it|review\s+it|review\s+(?:the\s+)?(?:quote|quotation|order|items?))\b/.test(cleaned)) {
    return { action: 'repeat', changeType: 'repeat', message: '' };
  }

  const clauses = splitCompoundClauses(raw);
  const state = {
    changes: [],
    asked: [],
    notFound: [],
    changedIndex: null,
    changeType: 'updated',
  };

  for (const clause of clauses) {
    executeSingleClause(clause, draft, matcher, state);
  }

  if (state.changes.length > 0 || state.asked.length > 0) {
    const parts = [];
    if (state.changes.length > 0) {
      const cap = state.changes.join(', ');
      parts.push(cap.charAt(0).toUpperCase() + cap.slice(1) + '.');
    }
    if (state.asked.length > 0) {
      parts.push(`Did you mean ${state.asked[0]}?`);
    }
    if (state.notFound.length > 0) {
      parts.push(`I can't find "${state.notFound.join(', ')}" in the catalog.`);
    }
    return {
      action: 'updated',
      changeType: state.changeType,
      changedIndex: state.changedIndex,
      message: parts.join(' '),
    };
  }

  // Only say "I can't find" if there was a REAL non-filler unknown word!
  if (state.notFound.length > 0) {
    return {
      action: 'not_found',
      changeType: 'none',
      message: `I can't find "${state.notFound.join(', ')}" in the catalog.`,
    };
  }

  return {
    action: 'conversational',
    changeType: 'none',
    message: 'Listening. Say add, cut, remove, rename, change, or confirm.',
  };
}

module.exports = { handleCommand, splitCompoundClauses, addOrMergeItem };
