const express = require('express');

const { addClient, removeClient } = require('../lib/events');
const { getStatusSnapshot } = require('../services/whatsapp/connection');
const { getCampaignStatus } = require('../services/broadcast/bulkEngine');

const router = express.Router();

router.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'status', payload: getStatusSnapshot() })}\n\n`);
  res.write(`data: ${JSON.stringify({ type: 'bulk_status', payload: getCampaignStatus() })}\n\n`);
  addClient(res);

  req.on('close', () => {
    removeClient(res);
  });
});

module.exports = router;
