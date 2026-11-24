const express = require('express');

const { generateTestReply, getAiStatus } = require('../services/ai/aiEngine');

const router = express.Router();

router.get('/api/ai/status', async (req, res) => {
  res.json(await getAiStatus());
});

router.post('/api/ai/test', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ ok: false, error: 'Type a test message first' });
  try {
    res.json({ ok: true, ...(await generateTestReply(text)) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;
