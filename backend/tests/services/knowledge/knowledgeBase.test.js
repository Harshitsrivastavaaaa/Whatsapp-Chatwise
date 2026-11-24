const { test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

let kb;
let ai;

before(() => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-kb-'));
  kb = require('../../../src/services/knowledge/knowledgeBase');
  ai = require('../../../src/services/ai/aiEngine');
});

beforeEach(() => {
  for (const item of [...kb.listKnowledge()]) kb.deleteKnowledge(item.id);
});

const filler = 'Our team reviews every order carefully and packs it by hand before it leaves the workshop. '.repeat(4);

function addCatalogue() {
  kb.addKnowledge({ title: 'Website package', content: `Business website, 5 pages, Rs 15,000. ${filler}` });
  kb.addKnowledge({ title: 'Logo design', content: `Three logo concepts for Rs 4,000. ${filler}` });
  kb.addKnowledge({ title: 'Delivery', content: `Orders arrive within 7 days across India. ${filler}` });
  kb.addKnowledge({ title: 'Refund policy', content: `Full refund within 14 days of purchase. ${filler}` });
  kb.addKnowledge({ title: 'Office location', content: `We are at MG Road, Bengaluru. ${filler}` });
}

const titles = (items) => items.map((item) => item.title);

test('entries can be added, edited and deleted', () => {
  const item = kb.addKnowledge({ title: ' Tea ', content: ' Rs 100 ' });
  assert.equal(item.title, 'Tea');
  kb.updateKnowledge(item.id, { title: 'Green tea', content: 'Rs 120' });
  assert.equal(kb.listKnowledge()[0].content, 'Rs 120');
  kb.deleteKnowledge(item.id);
  assert.equal(kb.listKnowledge().length, 0);
});

test('bad entries are rejected with a clear message', () => {
  assert.throws(() => kb.addKnowledge({ title: '', content: 'x' }), /name/);
  assert.throws(() => kb.addKnowledge({ title: 'x', content: '  ' }), /details/);
  assert.throws(() => kb.addKnowledge({ title: 'x', content: 'y'.repeat(4001) }), /at most/);
  assert.throws(() => kb.updateKnowledge('missing', { title: 'x', content: 'y' }), /no longer exists/);
});

test('a small knowledge base is used whole, so products can be compared', () => {
  kb.addKnowledge({ title: 'Tea', content: 'Rs 100' });
  kb.addKnowledge({ title: 'Coffee', content: 'Rs 150' });
  assert.equal(kb.searchKnowledge('anything at all').length, 2);
});

test('a large knowledge base returns only what matches', () => {
  addCatalogue();
  assert.equal(titles(kb.searchKnowledge('Do you make a logo?'))[0], 'Logo design');
  assert.equal(titles(kb.searchKnowledge('Tell me about the website'))[0], 'Website package');
});

test('different words for the same thing still match', () => {
  addCatalogue();
  assert.equal(titles(kb.searchKnowledge('how long does shipping take'))[0], 'Delivery');
  assert.equal(titles(kb.searchKnowledge('can I get my money back, refunds?'))[0], 'Refund policy');
  assert.equal(titles(kb.searchKnowledge('shop kahan hai'))[0], 'Office location');
});

test('Hinglish price questions find the product', () => {
  addCatalogue();
  assert.equal(titles(kb.searchKnowledge('website ka kitna lagega'))[0], 'Website package');
});

test('an unrelated message returns nothing, rather than a random product', () => {
  addCatalogue();
  assert.deepEqual(kb.searchKnowledge('zebra umbrella'), []);
});

test('results stay within what a small model can read', () => {
  addCatalogue();
  const results = kb.searchKnowledge('price website logo delivery refund office orders');
  const size = results.reduce((sum, item) => sum + item.title.length + item.content.length, 0);
  assert.ok(size <= 1500, String(size));
});

test('a very long entry is shortened instead of being dropped', () => {
  kb.addKnowledge({ title: 'Catalogue', content: `Laptop bags cost Rs 999. ${'more text '.repeat(380)}` });
  const [result] = kb.searchKnowledge('laptop');
  assert.match(result.content, /Rs 999/);
  assert.ok(result.content.length < 1500);
});

test('documents are split into entries, using headings as titles', () => {
  const entries = kb.splitIntoEntries(`Website package\n${'Five pages. '.repeat(30)}\n\nDelivery\n${'Seven days. '.repeat(40)}`, 'prices.pdf');
  assert.equal(entries.length, 2);
  assert.deepEqual(titles(entries), ['Website package', 'Delivery']);
});

test('short sections stay separate, without repeating the heading', () => {
  const entries = kb.splitIntoEntries('Mugs\nCeramic mug, Rs 299.\n\nT-shirts\nCotton, Rs 599 each.\nPrinting is extra.', 'catalogue.txt');
  assert.deepEqual(entries, [
    { title: 'Mugs', content: 'Ceramic mug, Rs 299.' },
    { title: 'T-shirts', content: 'Cotton, Rs 599 each.\nPrinting is extra.' }
  ]);
});

test('a document with no headings is named after the file', () => {
  const [entry] = kb.splitIntoEntries(`${'word '.repeat(30)}`, 'catalogue.pdf');
  assert.equal(entry.title, 'catalogue');
});

test('an empty import gets a clear message', () => {
  assert.throws(() => kb.importKnowledge('   ', 'empty.txt'), /No readable text/);
});

test('entries survive a restart', () => {
  kb.addKnowledge({ title: 'Tea', content: 'Rs 100' });
  const saved = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'knowledge.json'), 'utf8'));
  assert.equal(saved[0].title, 'Tea');
});

test('matching product information reaches the prompt, and nothing else does', () => {
  addCatalogue();
  const settings = { persona: '', knowledge: '' };
  const prompt = ai.buildRequestMessages([{ role: 'user', content: 'Do you make a logo?' }], settings)[0].content;
  assert.match(prompt, /Logo design: Three logo concepts for Rs 4,000/);
  assert.match(prompt, /repeat names and prices exactly/);
  assert.doesNotMatch(prompt, /MG Road/);
});

test('when nothing matches, the model is told not to confirm anything', () => {
  addCatalogue();
  const prompt = ai.buildRequestMessages([{ role: 'user', content: 'Do you sell zebra umbrellas?' }], { persona: '', knowledge: '' })[0].content;
  assert.match(prompt, /Do not say yes or no/);
  assert.doesNotMatch(prompt, /Product information/);
});

test('with no knowledge, the prompt has no product section', () => {
  const prompt = ai.buildRequestMessages([{ role: 'user', content: 'hello there' }], { persona: '', knowledge: '' })[0].content;
  assert.doesNotMatch(prompt, /Product information/);
});
