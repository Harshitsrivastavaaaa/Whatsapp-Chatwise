const { broadcastEvent } = require('../../lib/events');
const {
  loadConfig,
  addLogEntry,
  resolveContact,
  getManualPauseRemainingMs,
  commitReply
} = require('../rules/ruleEngine');
const { setChangeListener, setAutoSender, rememberMessage, removeDraft } = require('../ai/aiEngine');
const { getSocket, isConnected } = require('./connection');

setChangeListener((drafts) => broadcastEvent('drafts', drafts));

// If two bots end up talking to each other, this stops them after a while
const MAX_AUTO_AI_REPLIES_PER_HOUR = 10;
const autoReplyTimes = new Map();

function autoReplyLimitReached(chatJid) {
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const recent = (autoReplyTimes.get(chatJid) || []).filter((ts) => ts > hourAgo);
  autoReplyTimes.set(chatJid, recent);
  return recent.length >= MAX_AUTO_AI_REPLIES_PER_HOUR;
}

// Records a sent AI reply: the bot stays out of your way, and it joins the chat context
function finishDraftReply(draft, text, source, reason) {
  rememberMessage(draft.chatJid, 'assistant', text);
  removeDraft(draft.id);
  const chat = resolveContact(draft.chatJid);
  commitReply(chat.id);
  const sentLog = addLogEntry({
    status: 'replied',
    phone: chat.id,
    lid: chat.lid || null,
    senderName: draft.senderName,
    isGroup: false,
    incomingText: draft.incomingText,
    replyText: text,
    source,
    reason
  });
  broadcastEvent('log', sentLog);
  return chat;
}

// Anything that stops an automatic send leaves the reply as a normal draft for you to review
setAutoSender(async (draft) => {
  const chat = resolveContact(draft.chatJid);
  const config = loadConfig();
  if (draft.status === 'failed') {
    const failedLog = addLogEntry({
      status: 'failed',
      phone: chat.id,
      lid: chat.lid || null,
      senderName: draft.senderName,
      isGroup: false,
      incomingText: draft.incomingText,
      replyText: null,
      source: 'AI Auto-Reply',
      reason: `The AI could not reply: ${draft.error}`
    });
    broadcastEvent('log', failedLog);
    return;
  }
  if (getManualPauseRemainingMs([chat.id, chat.lid]) > 0) {
    removeDraft(draft.id);
    return;
  }
  if (
    config.ai.mode !== 'auto' ||
    !config.masterEnabled ||
    !isConnected() ||
    autoReplyLimitReached(draft.chatJid)
  ) {
    return;
  }

  await getSocket().sendMessage(draft.chatJid, { text: draft.draftText });
  autoReplyTimes.get(draft.chatJid).push(Date.now());
  finishDraftReply(draft, draft.draftText, 'AI Auto-Reply', 'Written and sent by the local AI');
});

module.exports = { finishDraftReply };
