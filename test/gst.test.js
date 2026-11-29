const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateQuote } = require('../server/gst');
const { TEMPLATES } = require('../server/pdf');

test('intra-state CGST + SGST calculation with discount', () => {
  const res = calculateQuote(
    [{ name: '3 HP Pump', qty: 2, rate: 18500, discount: 5, gst_rate: 18 }],
    { sellerStateCode: '33', buyerStateCode: '33' }
  );
  assert.equal(res.gstMode, 'intra');
  assert.equal(res.summary.totalTaxable, 35150);
  assert.equal(res.summary.grandTotal, 41477);
});

test('decimal cable length (45.8 m) calculates taxable and GST accurately', () => {
  const res = calculateQuote(
    [{ name: '1.5 sq mm FR PVC Copper Cable', qty: 45.8, rate: 24, discount: 0, gst_rate: 18 }],
    { sellerStateCode: '33', buyerStateCode: '33' }
  );
  assert.equal(res.summary.totalTaxable, 1099.2);
  assert.equal(res.summary.grandTotal, 1297);
});

test('five quotation PDF templates are available', () => {
  assert.deepEqual(Object.keys(TEMPLATES), ['classic', 'modern', 'minimal', 'amber', 'crimson']);
});
