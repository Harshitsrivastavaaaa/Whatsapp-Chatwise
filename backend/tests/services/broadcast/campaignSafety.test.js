const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Must be set first, so these tests never touch your real data
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-safety-'));

const safety = require('../../../src/services/broadcast/campaignSafety');
const bulk = require('../../../src/services/broadcast/bulkEngine');

const list = (count) =>
  Array.from({ length: count }, (_, i) => `9198${String(10000000 + i)}, Person ${i + 1}`).join('\n');

function fakeSocket({ failFrom = Infinity, onSend } = {}) {
  const sent = [];
  return {
    sent,
    user: { id: 'me' },
    sendPresenceUpdate: async () => {},
    sendMessage: async (jid, content) => {
      if (sent.length >= failFrom) throw new Error('Connection Closed');
      sent.push({ jid, content });
      onSend?.(sent.length);
    }
  };
}

async function finished() {
  for (let i = 0; i < 1500; i++) {
    if (!['running', 'paused'].includes(bulk.getCampaignStatus().status)) return bulk.getCampaignStatus();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('campaign did not finish');
}

async function run(options) {
  await bulk.startBulkCampaign({
    template: 'Hi {name}',
    typingSimulation: false,
    minDelay: 0,
    maxDelay: 0,
    batchSize: 0,
    broadcastEvent: () => {},
    ...options
  });
  return finished();
}

beforeEach(() => {
  safety.clearProgress();
  safety.recordRestriction({ active: false });
});

// The exact notification WhatsApp sent when this account was restricted
const REAL_NOTICE = {
  tag: 'notification',
  attrs: { from: '@s.whatsapp.net', type: 'mex', id: '1373070456', t: '1794043529' },
  content: [
    {
      tag: 'update',
      attrs: { op_name: 'NotificationUserReachoutTimelockUpdate' },
      content: Buffer.from('{"data":{"xwa2_notify_account_reachout_timelock":{"enforcement_type":"DEFAULT","is_active":true,"time_enforcement_ends":"1794129929"}}}')
    }
  ]
};

test('the real restriction notice is understood', () => {
  assert.deepEqual(safety.parseRestrictionNotice(REAL_NOTICE), { active: true, until: 1794129929000 });
});

test('other notifications are ignored safely', () => {
  assert.equal(safety.parseRestrictionNotice({ attrs: { type: 'account_sync' }, content: [] }), null);
  assert.equal(safety.parseRestrictionNotice({ attrs: { type: 'mex' }, content: [{ tag: 'update', content: Buffer.from('not json') }] }), null);
  assert.equal(safety.parseRestrictionNotice({ attrs: { type: 'mex' }, content: [{ tag: 'update', content: Buffer.from('{"data":{"other":{}}}') }] }), null);
  assert.equal(safety.parseRestrictionNotice({ attrs: { type: 'mex' }, content: 'text' }), null);
  assert.equal(safety.parseRestrictionNotice(null), null);
});

test('a restriction is saved, survives a read, and ends by itself', () => {
  const now = Date.now();
  safety.recordRestriction({ active: true, until: now + 60000 }, now);
  assert.equal(safety.getRestriction(now).until, now + 60000);
  assert.equal(safety.getRestriction(now + 60001), null);
  assert.equal(safety.getRestriction(now), null);
});

test('WhatsApp lifting a restriction clears it', () => {
  const until = Date.now() + 60000;
  safety.recordRestriction({ active: true, until });
  safety.recordRestriction({ active: false, until });
  assert.equal(safety.getRestriction(), null);
});

test('sending is blocked while restricted, and nothing goes out', async () => {
  safety.recordRestriction({ active: true, until: Date.now() + 60000 });
  const sock = fakeSocket();
  await assert.rejects(run({ rawRecipients: list(2), getSocket: () => sock }), /restricted this number/);
  assert.equal(sock.sent.length, 0);
  assert.equal(safety.loadProgress(), null);
});

test('test mode still works while restricted, and saves no progress', async () => {
  safety.recordRestriction({ active: true, until: Date.now() + 60000 });
  const sock = fakeSocket();
  const status = await run({ rawRecipients: list(1), dryRun: true, getSocket: () => sock });
  assert.equal(status.status, 'completed');
  assert.equal(sock.sent.length, 0);
  assert.equal(safety.loadProgress(), null);
});

test('a lost connection stops the campaign at once', async () => {
  let online = true;
  const sock = fakeSocket({ onSend: (count) => { if (count === 2) online = false; } });
  const status = await run({ rawRecipients: list(6), getSocket: () => sock, isConnected: () => online });

  assert.equal(sock.sent.length, 2);
  assert.equal(status.status, 'stopped');
  assert.equal(status.failed, 0);
  assert.match(status.infoMessage, /not connected/);
  assert.equal(safety.getProgressSummary().remaining, 4);
});

test('3 failures in a row stop the campaign', async () => {
  const sock = fakeSocket({ failFrom: 2 });
  const status = await run({ rawRecipients: list(10), getSocket: () => sock });

  assert.equal(status.status, 'stopped');
  assert.equal(status.sent, 2);
  assert.equal(status.failed, 3);
  assert.match(status.infoMessage, /3 failed sends in a row/);
});

test('an occasional failure does not stop the campaign', async () => {
  let calls = 0;
  const sock = fakeSocket();
  const send = sock.sendMessage;
  sock.sendMessage = async (...args) => {
    calls += 1;
    if (calls % 2 === 0) throw new Error('One bad number');
    return send(...args);
  };
  const status = await run({ rawRecipients: list(6), getSocket: () => sock });
  assert.equal(status.status, 'completed');
  assert.equal(status.sent, 3);
});

test('a safety stop during a pause works, and names the reason', async () => {
  const sock = fakeSocket({ onSend: (count) => { if (count === 1) bulk.haltCampaign('WhatsApp restricted this number'); } });
  const status = await run({ rawRecipients: list(5), getSocket: () => sock });
  assert.equal(sock.sent.length, 1);
  assert.equal(status.status, 'stopped');
  assert.match(status.infoMessage, /restricted/);
});

test('progress records who got it and who did not', async () => {
  const sock = fakeSocket({ failFrom: 3 });
  await run({ rawRecipients: list(8), getSocket: () => sock });
  const summary = safety.getProgressSummary();
  assert.equal(summary.total, 8);
  assert.equal(summary.sent, 3);
  assert.equal(summary.failed, 3);
  assert.equal(summary.remaining, 5);
});

test('continuing never messages someone twice, and retries failures', async () => {
  const first = fakeSocket({ failFrom: 3 });
  await run({ rawRecipients: list(8), getSocket: () => first });
  const alreadySent = new Set(first.sent.map((s) => s.jid));

  const batch = safety.getNextBatch(4);
  assert.equal(batch.count, 4);
  assert.equal(batch.template, 'Hi {name}');
  assert.match(batch.text, /Person 4/);

  const second = fakeSocket();
  await run({ rawRecipients: batch.text, resumeId: batch.resumeId, getSocket: () => second });
  assert.equal(second.sent.length, 4);
  assert.ok(second.sent.every((s) => !alreadySent.has(s.jid)));
  assert.match(second.sent[0].content.text, /Person 4/);
  assert.equal(safety.getProgressSummary().remaining, 1);
});

test('when everyone has been reached, the saved campaign is finished', async () => {
  const sock = fakeSocket();
  await run({ rawRecipients: list(3), getSocket: () => sock });
  assert.equal(safety.getProgressSummary(), null);
  assert.throws(() => safety.getNextBatch(10), /Everyone/);
});

test('continuing with progress that has gone is refused', async () => {
  const sock = fakeSocket();
  await assert.rejects(run({ rawRecipients: list(1), resumeId: 'progress-old', getSocket: () => sock }), /progress/);
  assert.equal(sock.sent.length, 0);
});

test('a legacy campaign rebuilds from its exact original list', () => {
  fs.writeFileSync(
    path.join(process.env.DATA_DIR, 'campaign_progress.json'),
    JSON.stringify({ id: 'legacy-1', legacy: true, name: 'Old', total: 6, sent: 2 })
  );
  assert.deepEqual(safety.getProgressSummary(), { id: 'legacy-1', name: 'Old', legacy: true, total: 6, sent: 2, remaining: 4 });

  assert.throws(() => safety.importLegacyList(bulk.parseRecipientsList(list(5))), /5 numbers, but the campaign had 6/);
  assert.equal(safety.getProgressSummary().legacy, true);

  safety.importLegacyList(bulk.parseRecipientsList(list(6)));
  const batch = safety.getNextBatch(2);
  assert.match(batch.text, /Person 3/);
  assert.doesNotMatch(batch.text, /Person 2\b/);
  assert.equal(safety.getProgressSummary().remaining, 4);
});

test('batches keep extra columns, without stray commas', () => {
  safety.startProgress({ name: 'x', template: 't', recipients: [{ phone: '911', name: 'A', custom1: 'VIP' }, { phone: '912' }] });
  assert.equal(safety.getNextBatch(5).text, '911, A, VIP\n912');
});
