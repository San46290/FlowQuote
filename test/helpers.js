const fs = require('fs');
const path = require('path');
const { loadCatalog } = require('../server/catalog');
const { createMatcher } = require('../server/matcher');
const catalog = loadCatalog(fs.readFileSync(path.join(__dirname, '../data/catalog.sample.csv'), 'utf8'));
const matcher = createMatcher(catalog);
const summary = (draft) => draft.lines.map((l) => `${l.qty} ${l.item.sku} ${l.discountPct}${l.needsReview ? ' ?' : ''}`);
module.exports = { catalog, matcher, summary };
