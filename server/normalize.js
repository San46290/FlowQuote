'use strict';
// Turns raw speech text (English, Hinglish, romanised Tamil, some Devanagari/Tamil script)
// into one canonical form: digits for number words, "3hp", "1.5sqmm", "2inch", "metre", "pieces".

// Native-script words that browser speech recognition returns for hi-IN and ta-IN.
const NATIVE = {
  // Hindi
  'कोटेशन': 'quotation', 'के लिए': 'for', 'पंप सेट': 'pump set', 'पम्प सेट': 'pump set', 'पंप': 'pump', 'पम्प': 'pump',
  'मोटर': 'motor', 'केबल': 'cable', 'तार': 'wire', 'कॉपर': 'copper', 'स्टार्टर': 'starter', 'वाल्व': 'valve', 'पाइप': 'pipe',
  'एचपी': 'hp', 'हॉर्स पावर': 'hp', 'एमएम': 'mm', 'स्क्वायर': 'sq', 'मीटर': 'metre', 'पीस': 'pieces', 'नग': 'pieces',
  'प्रतिशत': 'percent', 'परसेंट': 'percent', 'डिस्काउंट': 'discount', 'छूट': 'discount', 'जीएसटी': 'gst', 'और': 'and',
  'एक': '1', 'दो': '2', 'तीन': '3', 'चार': '4', 'पांच': '5', 'पाँच': '5', 'छह': '6', 'सात': '7', 'आठ': '8', 'नौ': '9',
  'दस': '10', 'बीस': '20', 'पचास': '50', 'अस्सी': '80', 'सौ': '100', 'डेढ़': '1.5', 'ढाई': '2.5',
  'हाँ': 'yes', 'हां': 'yes', 'रद्द': 'cancel', 'हटाओ': 'remove',
  // Tamil
  'கொட்டேஷன்': 'quotation', 'பம்ப் செட்': 'pump set', 'பம்ப்': 'pump', 'மோட்டார்': 'motor', 'கேபிள்': 'cable',
  'ஒயர்': 'wire', 'ஸ்டார்ட்டர்': 'starter', 'வால்வு': 'valve', 'பைப்': 'pipe', 'ஹெச்பி': 'hp', 'எச்பி': 'hp',
  'மீட்டர்': 'metre', 'சதவீதம்': 'percent', 'தள்ளுபடி': 'discount', 'ஜிஎஸ்டி': 'gst', 'மற்றும்': 'and',
  'ஒன்று': '1', 'ஒரு': '1', 'இரண்டு': '2', 'ரெண்டு': '2', 'மூன்று': '3', 'மூணு': '3', 'நான்கு': '4', 'ஐந்து': '5', 'அஞ்சு': '5',
  'ஆறு': '6', 'ஏழு': '7', 'எட்டு': '8', 'ஒன்பது': '9', 'பத்து': '10', 'இருபது': '20', 'ஐம்பது': '50', 'எண்பது': '80', 'நூறு': '100',
  'ஆம்': 'yes', 'ரத்து': 'cancel', 'நீக்கு': 'remove',
};
const NATIVE_KEYS = Object.keys(NATIVE).sort((a, b) => b.length - a.length);
const NATIVE_RE = new RegExp(`(?<![\\p{L}\\p{M}])(?:${NATIVE_KEYS.join('|')})(?![\\p{L}\\p{M}])`, 'gu');

const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const INDIC = { ek: 1, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  bees: 20, pachas: 50, pachaas: 50, assi: 80, sau: 100, dedh: 1.5, dhai: 2.5, aadha: 0.5,
  onnu: 1, rendu: 2, randu: 2, moonu: 3, naalu: 4, nalu: 4, anju: 5, anchu: 5, aaru: 6, ezhu: 7, ettu: 8, ombodhu: 9, pathu: 10 };

function numberWords(text) {
  const tok = text.split(' ');
  const out = [];
  for (let i = 0; i < tok.length;) {
    const w = tok[i];
    // Hindi "do" (2) is also an English verb, so only convert it next to a unit or product word.
    const startsItem = /^(|,|and|aur|plus|quotation)$/.test(tok[i - 1] || '') && !/^(|,|it|the|a|an|not|you|me|this|that|i|we)$/.test(tok[i + 1] || '');
    if (w === 'do' && (startsItem || /^(hp|horse|unit|units|nos|pieces|piece|pcs|metre|meter|inch|pump|motor|coil|coils|percent)$/.test(tok[i + 1] || ''))) {
      out.push('2'); i++; continue;
    }
    // "second one", "the last one", "the 5 hp one" refer to an item, not a quantity.
    if (w === 'one' && (/^(first|second|third|fourth|fifth|last|this|that|same)$/.test(tok[i - 1] || '') ||
        (i === tok.length - 1 && /(hp|horse|mm|sqmm|inch|amp|kva|mfd|core)$/.test(tok[i - 1] || '')))) { out.push(w); i++; continue; }
    if (w in INDIC) { out.push(String(INDIC[w])); i++; continue; }
    if (!(w in UNITS || w in TENS || (w === 'hundred' && out.length === 0))) { out.push(w); i++; continue; }
    let total = 0, cur = 0, last = '';
    while (i < tok.length) {
      const t = tok[i];
      if (t in UNITS && (last === '' || last === 'scale' || (last === 'tens' && UNITS[t] < 10 && UNITS[t] > 0))) { cur += UNITS[t]; last = 'unit'; }
      else if (t in TENS && (last === '' || last === 'scale')) { cur += TENS[t]; last = 'tens'; }
      else if (t === 'hundred') { cur = (cur || 1) * 100; last = 'scale'; }
      else if (t === 'thousand' && last !== '') { total += (cur || 1) * 1000; cur = 0; last = 'scale'; }
      else if (t === 'and' && last === 'scale' && (tok[i + 1] in UNITS || tok[i + 1] in TENS)) { /* "hundred and twenty" */ }
      else break;
      i++;
    }
    out.push(String(total + cur));
  }
  return out.join(' ');
}

function normalize(input) {
  let s = String(input || '').normalize('NFC').toLowerCase();
  s = s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  s = s.replace(NATIVE_RE, (m) => NATIVE[m]);
  s = s.replace(/(\d),(?=\d{2,3}\b)/g, '$1');                 // 1,000 -> 1000
  s = s.replace(/%/g, ' percent ').replace(/per\s+cent/g, 'percent').replace(/½/g, ' 0.5 ');
  s = s.replace(/[!?;:"“”()]/g, ' , ').replace(/\.(?!\d)/g, ' , ');
  s = s.replace(/,/g, ' , ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();

  s = s.replace(/\bsaade (\w+)/g, (_, w) => { const n = INDIC[w] ?? UNITS[w] ?? Number(w); return Number.isFinite(n) ? String(n + 0.5) : `saade ${w}`; });
  s = s.replace(/\b(\w+) and (?:a )?half\b/g, (_, w) => { const n = UNITS[w] ?? INDIC[w] ?? Number(w); return Number.isFinite(n) ? String(n + 0.5) : `${w} and half`; });
  s = s.replace(/\bone and a half\b/g, '1.5');
  s = s.replace(/\b(?:a )?half (?=hp|horse|inch)/g, '0.5 ');
  s = numberWords(s);
  s = s.replace(/\b(\d+) point (\d+)\b/g, '$1.$2').replace(/(^| )point (\d+)\b/g, '$10.$2');
  s = s.replace(/\b1\/2\b/g, '0.5');
  s = s.replace(/\ba (?:couple of|pair of)\b/g, '2').replace(/\ba dozen\b/g, '12');

  s = s.replace(/\bh\.? ?p\.?(?![a-z])/g, 'hp').replace(/\b(?:horse ?power|horse)\b/g, 'hp');
  s = s.replace(/\bpumpset(s?)\b/g, 'pump set').replace(/\bstabilizer/g, 'stabiliser');
  s = s.replace(/\b(?:square|sq\.?) ?(?:mm|millimet(?:re|er)s?|m m)\b|\bsqmm\b|\bmm ?sq(?:uare)?\b/g, 'sqmm');
  s = s.replace(/\b(\d+(?:\.\d+)?) ?(?:square|sq)\b(?! ?mm)/g, '$1sqmm');
  s = s.replace(/\bmillimet(?:re|er)s?\b/g, 'mm');
  s = s.replace(/\b(\d+(?:\.\d+)?) ?(?:metres?|meters?|mtrs?|mts?|m)\b/g, '$1 metre').replace(/\b(?:metres|meters|meter|mtr)\b/g, 'metre');
  s = s.replace(/\b(\d+(?:\.\d+)?) ?(?:inches|inch)\b/g, '$1inch');
  s = s.replace(/\b(\d+(?:\.\d+)?) ?(hp|sqmm|kva|mfd)\b/g, '$1$2');
  s = s.replace(/\b(\d+(?:\.\d+)?) ?(?:amps?|ampere)\b/g, '$1amp').replace(/\b(\d+) a(?= (?:mcb|double|four|dp|fp))/g, '$1amp');
  s = s.replace(/\b(\d+) mcb\b/g, (m, n) => (n === '16' || n === '32' ? `${n}amp mcb` : m));
  s = s.replace(/\b(\d+(?:\.\d+)?) ?mm\b(?= (?:copper )?(?:wire|cable|flat|coil))/g, '$1sqmm');
  s = s.replace(/\b(\d+) core\b/g, '$1core').replace(/\bv ?([46])\b/g, 'v$1');
  return s.replace(/\s+/g, ' ').trim();
}

module.exports = { normalize };
