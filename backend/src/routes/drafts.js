const express = require('express');

const { recordManualActivity } = require('../services/rules/ruleEngine');
const { listDrafts, getDraft, regenerateDraft, removeDraft } = require('../services/ai/aiEngine');
const { getSocket, isConnected } = require('../services/whatsapp/connection');
const { finishDraftReply } = require('../services/whatsapp/aiReplies');

const router = express.Router();

router.get('/api/drafts', (req, res) => {
  res.json(listDrafts());
});

router.post('/api/drafts/:id/send', async (req, res) => {
  const draft = getDraft(req.params.id);
  if (!draft) return res.status(404).json({ ok: false, error: 'This draft no longer exists' });

  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ ok: false, error: 'The reply is empty' });
  if (text.length > 4096) return res.status(400).json({ ok: false, error: 'The reply is too long' });
  if (!isConnected()) {
    return res.status(409).json({ ok: false, error: 'WhatsApp is not connected. Your draft is still saved.' });
  }

  try {
    await getSocket().sendMessage(draft.chatJid, { text });
  } catch (err) {
    return res.status(500).json({ ok: false, error: `Could not send: ${err.message}` });
  }

  // Sending counts as you chatting, so the bot stays quiet here
  const chat = finishDraftReply(draft, text, 'AI Draft', 'AI draft approved by you');
  recordManualActivity([chat.id, chat.lid]);
  res.json({ ok: true });
});

router.post('/api/drafts/:id/regenerate', (req, res) => {
  if (!regenerateDraft(req.params.id)) {
    return res.status(404).json({ ok: false, error: 'This draft no longer exists' });
  }
  res.json({ ok: true });
});

router.delete('/api/drafts/:id', (req, res) => {
  removeDraft(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
