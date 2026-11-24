const { test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Must be set first, so these tests never touch your real campaign history
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bulk-'));
process.env.DATA_DIR = DATA_DIR;

const sharp = require('sharp');
const bulk = require('../../../src/services/broadcast/bulkEngine');

let PNG;
let JPEG;

before(async () => {
  const picture = () => sharp({ create: { width: 80, height: 60, channels: 3, background: '#0e7a4c' } });
  PNG = await picture().png().toBuffer();
  JPEG = await picture().jpeg().toBuffer();
});

function fakeSocket() {
  const sent = [];
  return {
    sent,
    user: { id: 'me' },
    sendPresenceUpdate: async () => {},
    sendMessage: async (jid, content) => {
      sent.push({ jid, content });
    }
  };
}

async function runCampaign(options) {
  const sock = fakeSocket();
  await bulk.startBulkCampaign({
    template: 'Hi {name}, new offer!',
    typingSimulation: false,
    minDelay: 0,
    maxDelay: 0,
    getSocket: () => sock,
    broadcastEvent: () => {},
    ...options
  });
  for (let i = 0; i < 500; i++) {
    if (!['running', 'paused'].includes(bulk.getCampaignStatus().status)) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return sock;
}

beforeEach(() => bulk.clearCampaignImage());

test('each person gets the image with their own caption', async () => {
  const image = await bulk.setCampaignImage(PNG);
  const sock = await runCampaign({ imageId: image.id, rawRecipients: '919811111111, Rahul\n919822222222, Priya' });

  assert.equal(sock.sent.length, 2);
  assert.equal(sock.sent[0].jid, '919811111111@s.whatsapp.net');
  assert.deepEqual(sock.sent[0].content.image, PNG);
  assert.equal(sock.sent[0].content.mimetype, 'image/png');
  assert.match(sock.sent[0].content.caption, /Rahul/);
  assert.match(sock.sent[1].content.caption, /Priya/);
  assert.equal(sock.sent[0].content.text, undefined);
  assert.equal(sock.sent[0].content.width, 80);
  assert.equal(sock.sent[0].content.height, 60);
  assert.ok(sock.sent[0].content.jpegThumbnail.length > 0);

  const status = bulk.getCampaignStatus();
  assert.equal(status.hasImage, true);
  assert.equal(status.logs[0].hasImage, true);
});

test('with no image, it sends plain text as before', async () => {
  const sock = await runCampaign({ rawRecipients: '919811111111, Rahul' });
  assert.match(sock.sent[0].content.text, /Rahul/);
  assert.equal(sock.sent[0].content.image, undefined);
  assert.equal(bulk.getCampaignStatus().hasImage, false);
});

test('an image left from earlier is not sent unless this campaign asks for it', async () => {
  await bulk.setCampaignImage(PNG);
  const sock = await runCampaign({ rawRecipients: '919811111111, Rahul' });
  assert.equal(sock.sent[0].content.image, undefined);
});

test('test mode with an image sends nothing', async () => {
  const image = await bulk.setCampaignImage(JPEG);
  const sock = await runCampaign({ imageId: image.id, dryRun: true, rawRecipients: '919811111111, Rahul' });
  assert.equal(sock.sent.length, 0);
  assert.equal(bulk.getCampaignStatus().logs[0].status, 'simulated');
});

test('an image that is no longer held stops the campaign before anything is sent', async () => {
  await assert.rejects(
    bulk.startBulkCampaign({
      imageId: 'img-old',
      rawRecipients: '919811111111, Rahul',
      template: 'Hi',
      broadcastEvent: () => {}
    }),
    /choose it again/
  );
});

test('a caption over WhatsApp\'s limit stops the campaign before anything is sent', async () => {
  const image = await bulk.setCampaignImage(PNG);
  await assert.rejects(
    bulk.startBulkCampaign({
      imageId: image.id,
      rawRecipients: '919811111111, Rahul',
      template: 'x'.repeat(1025),
      broadcastEvent: () => {}
    }),
    /at most 1024/
  );
});

test('a long message is fine when there is no image', async () => {
  const sock = await runCampaign({ template: 'x'.repeat(2000), rawRecipients: '919811111111, Rahul' });
  assert.equal(sock.sent.length, 1);
});

test('the file type comes from the contents, not the name', async () => {
  assert.equal((await bulk.setCampaignImage(PNG)).mimetype, 'image/png');
  assert.equal((await bulk.setCampaignImage(JPEG)).mimetype, 'image/jpeg');
  await assert.rejects(bulk.setCampaignImage(Buffer.from('<svg></svg>')), /JPG and PNG/);
  await assert.rejects(bulk.setCampaignImage(Buffer.from('GIF89a-not-allowed')), /JPG and PNG/);
});

test('a damaged file that only looks like an image is rejected', async () => {
  const damaged = Buffer.concat([PNG.subarray(0, 12), Buffer.alloc(64, 7)]);
  await assert.rejects(bulk.setCampaignImage(damaged), /damaged/);
});

test('empty and oversized files get a clear message', async () => {
  await assert.rejects(bulk.setCampaignImage(Buffer.alloc(0)), /Choose an image/);
  await assert.rejects(bulk.setCampaignImage({}), /Choose an image/);
  await assert.rejects(bulk.setCampaignImage(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)])), /too large/);
});

test('campaign history stays in the test folder', () => {
  assert.ok(fs.existsSync(path.join(DATA_DIR, 'bulk_campaigns.json')));
});
