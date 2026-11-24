const express = require('express');

const { getStatusSnapshot, reconnectWhatsApp, unlinkWhatsApp } = require('../services/whatsapp/connection');

const router = express.Router();

router.get('/api/status', (req, res) => {
  res.json(getStatusSnapshot());
});

router.post('/api/whatsapp/reconnect', async (req, res) => {
  try {
    await reconnectWhatsApp();
    res.json({ ok: true, status: getStatusSnapshot() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/api/whatsapp/logout', async (req, res) => {
  try {
    await unlinkWhatsApp();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;
