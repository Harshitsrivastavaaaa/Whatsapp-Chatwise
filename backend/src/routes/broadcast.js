const express = require('express');

const { broadcastEvent } = require('../lib/events');
const { readContactsFromPdf } = require('../services/documents/pdfContacts');
const { getSocket, isConnected } = require('../services/whatsapp/connection');
const {
  parseRecipientsList,
  startBulkCampaign,
  pauseCampaign,
  resumeCampaign,
  stopCampaign,
  getCampaignStatus,
  clearBulkLogs,
  loadSavedCampaigns,
  setCampaignImage,
  clearCampaignImage,
  getCampaignImageInfo,
  getCampaignImageFile
} = require('../services/broadcast/bulkEngine');
const {
  getRestriction,
  getProgressSummary,
  getNextBatch,
  importLegacyList,
  clearProgress
} = require('../services/broadcast/campaignSafety');

const router = express.Router();

router.get('/api/bulk/status', (req, res) => {
  res.json(getCampaignStatus());
});

router.post('/api/bulk/parse', (req, res) => {
  const { rawRecipients } = req.body || {};
  const list = parseRecipientsList(rawRecipients || '');
  res.json({ count: list.length, sample: list.slice(0, 10), list });
});

router.post('/api/bulk/parse-pdf', express.raw({ type: 'application/pdf', limit: '10mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) {
    return res.status(400).json({ ok: false, error: 'Upload a PDF file' });
  }
  try {
    const result = await readContactsFromPdf(req.body);
    const text = result.contacts.map((c) => (c.name ? `${c.phone}, ${c.name}` : c.phone)).join('\n');
    res.json({ ok: true, ...result, text });
  } catch (err) {
    res.status(422).json({ ok: false, error: err.message });
  }
});

router.get('/api/bulk/safety', (req, res) => {
  res.json({ restriction: getRestriction(), progress: getProgressSummary() });
});

router.post('/api/bulk/progress/next', (req, res) => {
  try {
    res.json({ ok: true, ...getNextBatch(Number(req.body?.count) || 10) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.post('/api/bulk/progress/import', (req, res) => {
  try {
    importLegacyList(parseRecipientsList(req.body?.rawRecipients || ''));
    res.json({ ok: true, progress: getProgressSummary() });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.delete('/api/bulk/progress', (req, res) => {
  clearProgress();
  res.json({ ok: true });
});

router.post('/api/bulk/image', express.raw({ type: ['image/*', 'application/octet-stream'], limit: '6mb' }), async (req, res) => {
  try {
    res.json({ ok: true, image: await setCampaignImage(req.body, String(req.query.name || 'image')) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.get('/api/bulk/image', (req, res) => {
  res.json({ image: getCampaignImageInfo() });
});

router.get('/api/bulk/image/file', (req, res) => {
  const image = getCampaignImageFile();
  if (!image) return res.status(404).json({ ok: false, error: 'No image is selected' });
  res.type(image.mimetype).send(image.buffer);
});

router.delete('/api/bulk/image', (req, res) => {
  clearCampaignImage();
  res.json({ ok: true });
});

router.post('/api/bulk/start', async (req, res) => {
  try {
    const status = await startBulkCampaign({
      ...req.body,
      isConnected,
      getSocket,
      broadcastEvent
    });
    res.json({ ok: true, status });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.post('/api/bulk/pause', (req, res) => {
  const success = pauseCampaign();
  broadcastEvent('bulk_status', getCampaignStatus());
  res.json({ ok: success, status: getCampaignStatus() });
});

router.post('/api/bulk/resume', (req, res) => {
  const success = resumeCampaign();
  broadcastEvent('bulk_status', getCampaignStatus());
  res.json({ ok: success, status: getCampaignStatus() });
});

router.post('/api/bulk/stop', (req, res) => {
  const success = stopCampaign();
  broadcastEvent('bulk_status', getCampaignStatus());
  res.json({ ok: success, status: getCampaignStatus() });
});

router.delete('/api/bulk/logs', (req, res) => {
  clearBulkLogs();
  broadcastEvent('bulk_status', getCampaignStatus());
  res.json({ ok: true });
});

router.get('/api/bulk/history', (req, res) => {
  res.json(loadSavedCampaigns());
});

module.exports = router;
