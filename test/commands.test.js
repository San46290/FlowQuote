const test = require('node:test');
const assert = require('node:assert/strict');
const { handleCommand } = require('../server/commands');
const { createMatcher } = require('../server/matcher');

const sampleMatcher = createMatcher([
  { sku: 'PMP-001', name: '3 HP Monoblock Pump Set', aliases: '3hp motor, 3 hp pump', hsn: '8413', unit: 'units', rate: 18500, gst_rate: 18 },
  { sku: 'CBL-001', name: '1.5 sq mm FR PVC Copper Cable', aliases: '1.5 sqmm copper cable, 1.5 cable, copper cable, cable', hsn: '8544', unit: 'm', rate: 24, gst_rate: 18 },
]);

function makeDraft() {
  return {
    customer: 'Sharma Traders',
    gstMode: 'intra',
    pendingConfirmations: [],
    items: [
      { sku: 'CBL-001', name: '1.5 sq mm FR PVC Copper Cable', unit: 'm', qty: 50, rate: 24, discount: 0, gst_rate: 18 },
    ],
  };
}

test('filler phrase "Okay, do this" never triggers "I can\'t find in catalog"', () => {
  const draft = makeDraft();
  const res = handleCommand('Okay, do this', draft, sampleMatcher);
  assert.equal(res.action, 'conversational');
  assert.doesNotMatch(res.message, /can't find/i);
});

test('"Add 1.5 square metre copper cable without GST" removes GST and adds cable', () => {
  const draft = { customer: 'Sharma Traders', gstMode: 'intra', pendingConfirmations: [], items: [] };
  const res = handleCommand('Okay, please add 1.5 square metre copper cable without GST.', draft, sampleMatcher);
  assert.equal(draft.gstMode, 'without_gst');
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].sku, 'CBL-001');
  assert.match(res.message, /removed gst/i);
  assert.match(res.message, /added/i);
});

test('cutting 4.2 m from 50 m cable calculates 45.8 m', () => {
  const draft = makeDraft();
  handleCommand('cut 4.2 m from cable', draft, sampleMatcher);
  assert.equal(draft.items[0].qty, 45.8);
});

test('adding the same product merges quantity instead of duplicating row', () => {
  const draft = {
    customer: 'Sharma Traders',
    gstMode: 'intra',
    pendingConfirmations: [],
    items: [{ sku: 'PMP-001', name: '3 HP Monoblock Pump Set', unit: 'units', qty: 1, rate: 18500, discount: 0, gst_rate: 18 }],
  };
  handleCommand('add a 3 HP pump', draft, sampleMatcher);
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].qty, 2);
});

test('changing state by voice ("change state to Karnataka") switches GST to IGST and sets state code 29', () => {
  const draft = makeDraft();
  draft.sellerStateCode = '33';
  const res = handleCommand('change state to Karnataka', draft, sampleMatcher);
  assert.equal(draft.buyerStateCode, '29');
  assert.equal(draft.buyerStateName, 'Karnataka');
  assert.equal(draft.gstMode, 'igst');
  assert.match(res.message, /karnataka/i);
});

test('setting buyer GST number by voice sets buyerGstin and auto-updates state to Karnataka (IGST)', () => {
  const draft = makeDraft();
  draft.sellerStateCode = '33';
  const res = handleCommand('buyer GST number is 29ABCDE1234F1Z5', draft, sampleMatcher);
  assert.equal(draft.buyerGstin, '29ABCDE1234F1Z5');
  assert.equal(draft.buyerStateCode, '29');
  assert.equal(draft.buyerStateName, 'Karnataka');
  assert.equal(draft.gstMode, 'igst');
  assert.match(res.message, /29ABCDE1234F1Z5/);
});

test('saying "review it" triggers repeat readback', () => {
  const draft = makeDraft();
  const res = handleCommand('Oh okay, review it thank you', draft, sampleMatcher);
  assert.equal(res.action, 'repeat');
});

test('removing "that one" removes the last added item', () => {
  const draft = makeDraft();
  const res = handleCommand('remove that one', draft, sampleMatcher);
  assert.equal(draft.items.length, 0);
  assert.match(res.message, /removed/i);
});
