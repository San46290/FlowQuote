const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');

test('order, edit, confirm and download over HTTP', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fq-'));
  const server = createApp({ generatedDir: dir }).listen(0);
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const say = async (text, sessionId = 'test-session-1') => {
    const r = await fetch(`${base}/api/utterance`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, text }) });
    return { status: r.status, ...(await r.json()) };
  };
  await say('Quotation for Sharma Traders: 2 units of 3 HP pump set at 5% discount and 80 m cable.');
  await say('first one');
  const done = await say('confirm');
  assert.equal(done.action, 'confirmed');
  assert.equal(done.draft.totals.grandTotal, 46386);
  const pdf = Buffer.from(await (await fetch(base + done.pdfUrl)).arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal((await say('x', 'bad')).status, 400);
  assert.equal((await fetch(`${base}/api/status`).then((r) => r.json())).keysRequired, false);

  const form = new FormData();
  form.append('sessionId', 'test-session-2');
  form.append('catalog', new Blob(['sku,name,aliases,hsn,unit,rate,gst_rate\nA1,CCTV Camera,cctv,8525,Nos,1500,18\n']), 'c.csv');
  assert.equal((await fetch(`${base}/api/catalog`, { method: 'POST', body: form })).status, 200);
  assert.equal((await say('2 cctv camera', 'test-session-2')).draft.lines[0].sku, 'A1');
  assert.equal((await say('quotation for Ravi 2 cctv camera')).draft.lines.length, 0, 'other sessions keep the sample catalogue');
});
