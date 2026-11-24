const express = require('express');

const { broadcastEvent } = require('../lib/events');
const {
  loadLogs,
  addLogEntry,
  clearLogs,
  evaluateIncomingMessage,
  resetCooldowns,
  normalizePhone
} = require('../services/rules/ruleEngine');

const router = express.Router();

router.get('/api/logs', (req, res) => {
  res.json(loadLogs());
});

router.delete('/api/logs', (req, res) => {
  clearLogs();
  broadcastEvent('logs_cleared', {});
  res.json({ ok: true });
});

router.post('/api/cooldowns/reset', (req, res) => {
  resetCooldowns();
  res.json({ ok: true });
});

router.post('/api/simulate', (req, res) => {
  const { phone = '919876543210', senderName = 'Alex', text = '', isGroup = false, ignoreCooldown = true } = req.body || {};
  const result = evaluateIncomingMessage({
    phone,
    senderName,
    text,
    isGroup: Boolean(isGroup),
    ignoreCooldown: Boolean(ignoreCooldown)
  });

  const logEntry = addLogEntry({
    status: result.shouldReply ? 'simulated_reply' : 'simulated_skip',
    phone: normalizePhone(phone) || '919876543210',
    senderName,
    isGroup: Boolean(isGroup),
    incomingText: text,
    replyText: result.replyText || null,
    source: result.source || null,
    reason: result.shouldReply
      ? (result.matchedKeyword ? `Matched keyword "${result.matchedKeyword}"` : 'Away auto-response')
      : result.reason
  });

  broadcastEvent('log', logEntry);
  res.json({ result, logEntry });
});

module.exports = router;
