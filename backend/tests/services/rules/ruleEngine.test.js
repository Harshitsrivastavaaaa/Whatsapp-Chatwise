const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// Must be set before ruleEngine loads, so tests never touch your real data/
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-rules-'));
process.env.DATA_DIR = DATA_DIR;

const engine = require('../../../src/services/rules/ruleEngine');

const LID = '176480340430902';
const LID_JID = `${LID}@lid`;
const PHONE = '919812345678';
const PHONE_JID = `${PHONE}@s.whatsapp.net`;

function setConfig(patch) {
  engine.saveConfig(engine.applyConfigPatch(engine.loadConfig(), patch));
}

function evaluate(contact, text = 'hi') {
  return engine.evaluateIncomingMessage({
    phone: contact.id,
    lid: contact.lid,
    senderName: 'Test',
    text
  });
}

beforeEach(() => {
  engine.resetCooldowns();
  setConfig({
    masterEnabled: true,
    manualPauseMinutes: 30,
    contactCooldownSeconds: 60,
    contactFilter: { mode: 'blacklist', whitelist: [], blacklist: [] }
  });
});

test('senderPn turns a hidden LID into the real phone', () => {
  const contact = engine.resolveContact(LID_JID, PHONE_JID);
  assert.deepEqual(contact, { id: PHONE, phone: PHONE, lid: LID });
});

test('a learned LID resolves later messages that have no senderPn', () => {
  engine.resolveContact(LID_JID, PHONE_JID);
  assert.equal(engine.resolveContact(LID_JID).id, PHONE);
  assert.equal(engine.resolveContact(PHONE_JID).lid, LID);
});

test('learnContacts maps pairs from the synced contact list', () => {
  engine.learnContacts([{ id: '222222222222222@lid', jid: '918888888888@s.whatsapp.net' }]);
  assert.equal(engine.resolveContact('222222222222222@lid').id, '918888888888');
});

test('blacklisting a real number blocks that contact arriving as a LID', () => {
  setConfig({ contactFilter: { blacklist: [{ phone: PHONE, label: 'Friend' }] } });
  const decision = evaluate(engine.resolveContact(LID_JID, PHONE_JID));
  assert.equal(decision.shouldReply, false);
  assert.match(decision.reason, /Blacklist/);
});

test('blacklisting a LID still works once the real phone is known', () => {
  setConfig({ contactFilter: { blacklist: [{ phone: LID, label: '' }] } });
  assert.equal(evaluate(engine.resolveContact(LID_JID, PHONE_JID)).shouldReply, false);
});

test('an unresolved LID never matches a phone on its last 10 digits', () => {
  const unknownLid = '555550340430902';
  setConfig({ contactFilter: { blacklist: [{ phone: '910340430902', label: '' }] } });
  const contact = engine.resolveContact(`${unknownLid}@lid`);
  assert.equal(contact.id, unknownLid);
  assert.equal(evaluate(contact).shouldReply, true);
});

test('typing in a chat pauses replies there, and only there', () => {
  const contact = engine.resolveContact(PHONE_JID);
  engine.recordManualActivity([contact.id, contact.lid]);
  const decision = evaluate(contact);
  assert.equal(decision.shouldReply, false);
  assert.match(decision.reason, /paused/);
  assert.equal(evaluate(engine.resolveContact('917777777777@s.whatsapp.net')).shouldReply, true);
});

test('a pause of 0 minutes turns the feature off', () => {
  setConfig({ manualPauseMinutes: 0 });
  const contact = engine.resolveContact(PHONE_JID);
  engine.recordManualActivity([contact.id]);
  assert.equal(evaluate(contact).shouldReply, true);
});

test('evaluating does not start a cooldown, so a failed send costs nothing', () => {
  const contact = engine.resolveContact(PHONE_JID);
  const first = evaluate(contact);
  assert.equal(first.shouldReply, true);
  engine.reserveReply(contact.id);
  engine.releaseReply(contact.id);
  assert.equal(evaluate(contact).shouldReply, true);
});

test('a second message during the typing delay cannot double-reply', () => {
  const contact = engine.resolveContact(PHONE_JID);
  engine.reserveReply(contact.id);
  const decision = evaluate(contact, 'hello');
  engine.releaseReply(contact.id);
  assert.equal(decision.shouldReply, false);
  assert.match(decision.reason, /on its way/);
});

test('one reply blocks any other reply to that contact for the gap', () => {
  const contact = engine.resolveContact(PHONE_JID);
  const first = evaluate(contact, 'hi');
  engine.commitReply(contact.id, first.cooldownKey);
  const away = evaluate(contact, 'something no rule matches');
  assert.equal(away.shouldReply, false);
  assert.match(away.reason, /moments ago/);
});

test('rule cooldown still applies after the contact gap passes', () => {
  setConfig({ contactCooldownSeconds: 0 });
  const contact = engine.resolveContact(PHONE_JID);
  const first = evaluate(contact, 'hi');
  engine.commitReply(contact.id, first.cooldownKey);
  const second = evaluate(contact, 'hi');
  assert.equal(second.shouldReply, false);
  assert.match(second.reason, /cooldown is active/);
});

test('cooldowns and LID lookups survive a restart', () => {
  const contact = engine.resolveContact(LID_JID, PHONE_JID);
  const first = evaluate(contact, 'hi');
  engine.commitReply(contact.id, first.cooldownKey);

  const script = `
    const e = require(${JSON.stringify(path.join(__dirname, '..', '..', '..', 'src', 'services', 'rules', 'ruleEngine.js'))});
    const c = e.resolveContact(${JSON.stringify(LID_JID)});
    const d = e.evaluateIncomingMessage({ phone: c.id, lid: c.lid, senderName: 'T', text: 'hi' });
    console.log(JSON.stringify({ id: c.id, shouldReply: d.shouldReply }));
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, DATA_DIR },
    encoding: 'utf8'
  });
  assert.deepEqual(JSON.parse(out), { id: PHONE, shouldReply: false });
});

test('the simulator can ignore cooldowns and never starts one', () => {
  const contact = engine.resolveContact(PHONE_JID);
  engine.recordManualActivity([contact.id]);
  const decision = engine.evaluateIncomingMessage({
    phone: contact.id,
    senderName: 'T',
    text: 'hi',
    ignoreCooldown: true
  });
  assert.equal(decision.shouldReply, true);
});

test('config patch rejects bad values and keeps good ones', () => {
  const current = engine.loadConfig();
  const bad = [
    [{ defaultDelaySeconds: 'soon' }, /Reply Delay/],
    [{ defaultDelaySeconds: 99 }, /Reply Delay/],
    [{ masterEnabled: 'yes' }, /Auto-Reply/],
    [{ awayMode: { startTime: '25:00' } }, /start time/],
    [{ awayMode: { message: '   ' } }, /Away message/],
    [{ contactFilter: { mode: 'everyone' } }, /Filter Mode/],
    [{ contactFilter: { blacklist: [{ phone: 'abc' }] } }, /phone number/],
    [{ rules: 'none' }, /list/],
    [{ rules: [{ id: 'a', name: 'A', keywords: ['('], matchType: 'regex', replyText: 'x' }] }, /invalid regex/],
    [{ rules: [{ id: 'a', name: 'A', keywords: [], matchType: 'exact', replyText: 'x' }] }, /keyword/],
    [[], /object/]
  ];
  for (const [patch, message] of bad) {
    assert.throws(() => engine.applyConfigPatch(current, patch), message);
  }

  const next = engine.applyConfigPatch(current, { defaultDelaySeconds: 0, hacked: true });
  assert.equal(next.defaultDelaySeconds, 0);
  assert.equal('hacked' in next, false);
  assert.deepEqual(next.rules, current.rules);
});

test('partial away and contact updates keep the other fields', () => {
  const current = engine.loadConfig();
  const next = engine.applyConfigPatch(current, {
    awayMode: { enabled: false },
    contactFilter: { mode: 'all' }
  });
  assert.equal(next.awayMode.enabled, false);
  assert.equal(next.awayMode.message, current.awayMode.message);
  assert.deepEqual(next.contactFilter.blacklist, current.contactFilter.blacklist);
});

test('the default config passes its own validation', () => {
  const current = engine.loadConfig();
  assert.doesNotThrow(() => engine.applyConfigPatch(current, { ...current }));
});
