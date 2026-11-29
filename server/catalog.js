'use strict';
const { parse } = require('csv-parse/sync');

const REQUIRED = ['sku', 'name', 'hsn', 'unit', 'rate', 'gst_rate'];

function loadCatalog(csvText) {
  const rows = parse(csvText, { columns: (h) => h.map((c) => c.trim().toLowerCase()), skip_empty_lines: true, trim: true, bom: true });
  if (!rows.length) throw new Error('The catalogue has no rows');
  if (rows.length > 5000) throw new Error('The catalogue is limited to 5000 rows');
  const missing = REQUIRED.filter((c) => !(c in rows[0]));
  if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}`);
  return rows.map((r, i) => {
    const rate = Number(r.rate), gstRate = Number(r.gst_rate);
    if (!r.sku || !r.name || r.rate === '' || r.gst_rate === '' || !(rate >= 0) || !(gstRate >= 0 && gstRate <= 100)) {
      throw new Error(`Row ${i + 2}: check sku, name, rate and gst_rate`);
    }
    return { sku: r.sku, name: r.name, aliases: (r.aliases || '').split(',').map((a) => a.trim()).filter(Boolean),
      hsn: r.hsn, unit: r.unit || 'Nos', rate, gstRate };
  });
}

module.exports = { loadCatalog };
