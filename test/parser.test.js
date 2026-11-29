const test = require('node:test');
const assert = require('node:assert/strict');
const { extractCustomer, isNewQuoteIntent, isFillerOnlyChatter } = require('../server/parser');

test('extractCustomer stops before "and they are from Goyalpatti"', () => {
  const s = 'Hey create me a quotation for Sharma traders and they are from Goyalpatti.';
  assert.equal(isNewQuoteIntent(s), true);
  const { customer, remaining } = extractCustomer(s);
  assert.equal(customer, 'Sharma Traders');
  assert.equal(remaining, '');
});

test('filters out pure filler chatter like "Okay, do this" and "Wait a second, let me check"', () => {
  assert.equal(isFillerOnlyChatter('Okay, do this'), true);
  assert.equal(isFillerOnlyChatter('Wait a second, let me check'), true);
  assert.equal(isFillerOnlyChatter('Um, basically alright then'), true);
  assert.equal(isFillerOnlyChatter('Add 2 units of 3 HP pump'), false);
  assert.equal(isFillerOnlyChatter('Remove GST'), false);
});
