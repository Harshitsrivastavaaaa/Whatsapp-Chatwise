const express = require('express');

const { broadcastEvent } = require('../lib/events');
const { loadConfig, saveConfig, applyConfigPatch, RULE_TEMPLATES } = require('../services/rules/ruleEngine');

const router = express.Router();

router.get('/api/rules/templates', (req, res) => {
  res.json(RULE_TEMPLATES);
});

router.get('/api/config', (req, res) => {
  res.json(loadConfig());
});

router.put('/api/config', (req, res) => {
  let merged;
  try {
    merged = applyConfigPatch(loadConfig(), req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
  const updated = saveConfig(merged);
  broadcastEvent('config', updated);
  res.json(updated);
});

module.exports = router;
