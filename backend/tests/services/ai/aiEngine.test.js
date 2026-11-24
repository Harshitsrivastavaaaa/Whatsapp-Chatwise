const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

// A fake Ollama, so these tests never load a real model or touch your real data/
const requests = [];
let replyWith = () => ({ status: 200, body: { message: { content: 'Sure, sounds good.' } } });
let holdReplies = null;

const fakeOllama = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', async () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/version') return res.end('{"version":"test"}');
    if (req.url === '/api/tags') {
      return res.end(JSON.stringify({ models: [{ name: 'big:32b', size: 2 ** 34 }, { name: 'gemma2:2b', size: 2 ** 30 }] }));
    }
    requests.push(JSON.parse(raw));
    if (holdReplies) await holdReplies;
    const { status, body } = replyWith();
    res.statusCode = status;
    res.end(JSON.stringify(body));
  });
});

let ai;
let engine;

async function waitFor(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('timed out waiting for condition');
}

const draftFor = (chatJid) => ai.listDrafts().find((d) => d.chatJid === chatJid);

function queue(chatJid, incomingText) {
  ai.rememberMessage(chatJid, 'user', incomingText);
  ai.queueDraft({ chatJid, contactId: chatJid.split('@')[0], senderName: 'Test', incomingText });
}

before(async () => {
  await new Promise((resolve) => fakeOllama.listen(0, '127.0.0.1', resolve));
  process.env.OLLAMA_URL = `http://127.0.0.1:${fakeOllama.address().port}`;
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-ai-'));
  engine = require('../../../src/services/rules/ruleEngine');
  ai = require('../../../src/services/ai/aiEngine');
});

after(() => fakeOllama.close());

beforeEach(async () => {
  requests.length = 0;
  holdReplies = null;
  replyWith = () => ({ status: 200, body: { message: { content: 'Sure, sounds good.' } } });
  for (const draft of ai.listDrafts()) ai.removeDraft(draft.id);
  engine.resetCooldowns();
  engine.saveConfig(engine.applyConfigPatch(engine.loadConfig(), {
    masterEnabled: true,
    ai: { mode: 'draft', knowledge: 'Open 10 to 6.' },
    contactFilter: { mode: 'blacklist', whitelist: [], blacklist: [] }
  }));
});

test('a queued message becomes a ready draft, using your facts and local settings', async () => {
  queue('911@s.whatsapp.net', 'When are you open?');
  await waitFor(() => draftFor('911@s.whatsapp.net')?.status === 'ready');

  assert.equal(draftFor('911@s.whatsapp.net').draftText, 'Sure, sounds good.');
  const sent = requests[0];
  assert.equal(sent.model, 'gemma2:2b');
  assert.equal(sent.options.use_mmap, true);
  assert.match(sent.messages[0].content, /Open 10 to 6\./);
  assert.equal(sent.messages.at(-1).role, 'user');
  assert.match(sent.messages.at(-1).content, /When are you open\?/);
});

test('a second message updates the one draft for that chat', async () => {
  let release;
  holdReplies = new Promise((resolve) => (release = resolve));
  queue('912@s.whatsapp.net', 'hello there');
  await waitFor(() => requests.length === 1);
  queue('912@s.whatsapp.net', 'are you around');
  release();
  await waitFor(() => requests.length === 2 && draftFor('912@s.whatsapp.net')?.status === 'ready');

  assert.equal(ai.listDrafts().filter((d) => d.chatJid === '912@s.whatsapp.net').length, 1);
  assert.match(draftFor('912@s.whatsapp.net').incomingText, /hello there\nare you around/);
  assert.match(requests[1].messages.at(-1).content, /are you around/);
});

test('answering a chat yourself removes its draft, even mid-generation', async () => {
  let release;
  holdReplies = new Promise((resolve) => (release = resolve));
  queue('913@s.whatsapp.net', 'hello there');
  await waitFor(() => requests.length === 1);
  ai.removeDraftsForChat('913@s.whatsapp.net');
  release();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(draftFor('913@s.whatsapp.net'), undefined);
});

test('running out of memory fails the draft with a helpful message, and it can retry', async () => {
  replyWith = () => ({ status: 500, body: { error: 'failed to allocate CPU buffer' } });
  queue('914@s.whatsapp.net', 'hello there');
  await waitFor(() => draftFor('914@s.whatsapp.net')?.status === 'failed');
  assert.match(draftFor('914@s.whatsapp.net').error, /Not enough free memory/);

  replyWith = () => ({ status: 200, body: { message: { content: 'Back again.' } } });
  ai.regenerateDraft(draftFor('914@s.whatsapp.net').id);
  await waitFor(() => draftFor('914@s.whatsapp.net')?.status === 'ready');
  assert.equal(draftFor('914@s.whatsapp.net').draftText, 'Back again.');
  assert.equal(draftFor('914@s.whatsapp.net').error, null);
});

test('a missing model says so', async () => {
  replyWith = () => ({ status: 404, body: { error: "model 'gemma2:2b' not found" } });
  queue('915@s.whatsapp.net', 'hello there');
  await waitFor(() => draftFor('915@s.whatsapp.net')?.status === 'failed');
  assert.match(draftFor('915@s.whatsapp.net').error, /download-models/);
});

test('cleanReply removes quotes and anything after the first paragraph', () => {
  assert.equal(ai.cleanReply('"Hi there!"'), 'Hi there!');
  assert.equal(ai.cleanReply('Hi there!\n\n\nWrite a comprehensive essay'), 'Hi there!');
  assert.equal(ai.cleanReply('   '), '');
});

test('buildMessages merges turns and always ends on the contact', () => {
  assert.deepEqual(ai.buildMessages([], 'hi'), [{ role: 'user', content: 'hi' }]);
  assert.deepEqual(
    ai.buildMessages(
      [
        { role: 'assistant', content: 'old reply' },
        { role: 'user', content: 'one' },
        { role: 'user', content: 'two' }
      ],
      'two'
    ),
    [{ role: 'user', content: 'one\ntwo' }]
  );
  assert.equal(ai.buildMessages([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }], 'c').at(-1).content, 'c');
});

test('Hinglish is recognised, and plain English is not', () => {
  for (const text of ['Bhai kal milne aa sakta hai kya?', 'Haldiram chalna hai', 'Paise kab tak bhej dega?', 'KAISA HAI']) {
    assert.equal(ai.looksLikeHinglish(text), true, text);
  }
  for (const text of ['What are your working hours?', 'Free today', 'Hi, how much is a website?', 'Dal makhni with naan', '']) {
    assert.equal(ai.looksLikeHinglish(text), false, text);
  }
});

test('Hinglish messages get examples, and English ones stay short', () => {
  const settings = { persona: '', knowledge: '' };
  const hinglish = ai.buildRequestMessages([{ role: 'user', content: 'Kya kar raha hai?' }], settings);
  assert.match(hinglish[0].content, /Reply ONLY in Hinglish/);
  assert.equal(hinglish.length, 8);
  assert.equal(hinglish.at(-1).content, 'Kya kar raha hai?');

  const english = ai.buildRequestMessages([{ role: 'user', content: 'What time is it?' }], settings);
  assert.doesNotMatch(english[0].content, /Hinglish: Hindi words/);
  assert.equal(english.length, 2);
});

test('status lists installed models, smallest first', async () => {
  const status = await ai.getAiStatus();
  assert.equal(status.running, true);
  assert.deepEqual(status.models.map((m) => m.name), ['gemma2:2b', 'big:32b']);
});

function decide(text, extra = {}) {
  return engine.evaluateIncomingMessage({ phone: '919812345678', senderName: 'T', text, ...extra });
}

test('drafts are offered only when no keyword rule matches', () => {
  assert.ok(!decide('hi').draftEligible);
  assert.equal(decide('tell me about your work').draftEligible, true);
});

test('blacklisted contacts never reach the model', () => {
  engine.saveConfig(engine.applyConfigPatch(engine.loadConfig(), {
    contactFilter: { blacklist: [{ phone: '919812345678', label: '' }] }
  }));
  assert.ok(!decide('tell me about your work').draftEligible);
});

test('no draft while you are chatting there yourself', () => {
  engine.recordManualActivity(['919812345678']);
  assert.ok(!decide('tell me about your work').draftEligible);
});

test('drafts still work with Auto-Reply off, and nothing is auto-sent', () => {
  engine.saveConfig(engine.applyConfigPatch(engine.loadConfig(), { masterEnabled: false }));
  const decision = decide('tell me about your work');
  assert.equal(decision.shouldReply, false);
  assert.equal(decision.draftEligible, true);
});

test('AI settings are validated', () => {
  const current = engine.loadConfig();
  assert.throws(() => engine.applyConfigPatch(current, { ai: { mode: 'sometimes' } }), /mode/);
  assert.throws(() => engine.applyConfigPatch(current, { ai: { model: 'bad model!' } }), /model/);
  assert.throws(() => engine.applyConfigPatch(current, { ai: { knowledge: 'x'.repeat(1501) } }), /knowledge/);
  assert.equal(engine.applyConfigPatch(current, { ai: { mode: 'off' } }).ai.model, current.ai.model);
});
