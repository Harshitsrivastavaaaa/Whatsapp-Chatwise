const express = require('express');

const { broadcastEvent } = require('../lib/events');
const { readTextFromPdf } = require('../services/documents/pdfContacts');
const { saveFile } = require('../services/storage/fileStorage');
const {
  listKnowledge,
  addKnowledge,
  updateKnowledge,
  deleteKnowledge,
  importKnowledge
} = require('../services/knowledge/knowledgeBase');

const router = express.Router();

function sendKnowledge(res, status = 200, extra = {}) {
  broadcastEvent('knowledge', listKnowledge());
  res.status(status).json({ ok: true, items: listKnowledge(), ...extra });
}

router.get('/api/knowledge', (req, res) => {
  res.json({ ok: true, items: listKnowledge() });
});

router.post('/api/knowledge', (req, res) => {
  try {
    addKnowledge(req.body || {});
    sendKnowledge(res, 201);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.put('/api/knowledge/:id', (req, res) => {
  try {
    updateKnowledge(req.params.id, req.body || {});
    sendKnowledge(res);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.delete('/api/knowledge/:id', (req, res) => {
  deleteKnowledge(req.params.id);
  sendKnowledge(res);
});

router.post('/api/knowledge/import', express.raw({ type: 'application/pdf', limit: '10mb' }), async (req, res) => {
  try {
    const name = String(req.query.name || 'Imported document');
    const text = Buffer.isBuffer(req.body) ? (await readTextFromPdf(req.body)).text : String(req.body?.text || '');
    const added = importKnowledge(text, name);
    // The original stays in storage/uploads/knowledge, in case an entry needs checking later
    saveFile('knowledge', name, Buffer.isBuffer(req.body) ? req.body : Buffer.from(text));
    sendKnowledge(res, 201, { added: added.length });
  } catch (err) {
    res.status(422).json({ ok: false, error: err.message });
  }
});

module.exports = router;
