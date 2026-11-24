const { normalizeMessageContent } = require('@whiskeysockets/baileys');

const { broadcastEvent } = require('../../lib/events');
const {
  loadConfig,
  addLogEntry,
  evaluateIncomingMessage,
  resolveContact,
  recordManualActivity,
  getManualPauseRemainingMs,
  reserveReply,
  releaseReply,
  commitReply
} = require('../rules/ruleEngine');
const { rememberMessage, queueDraft, removeDraftsForChat } = require('../ai/aiEngine');

function extractMessageText(msg) {
  if (!msg || !msg.message) return '';
  // Opens the wrappers around disappearing, view-once and edited messages
  const m = normalizeMessageContent(msg.message) || msg.message;
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    ''
  );
}

// Sync traffic (key shares, history, reactions) also arrives as "from me" but isn't you chatting
const NON_CHAT_MESSAGE_KEYS = new Set([
  'protocolMessage',
  'reactionMessage',
  'senderKeyDistributionMessage',
  'messageContextInfo'
]);

function isChatMessage(msg) {
  return Object.keys(msg.message || {}).some((key) => !NON_CHAT_MESSAGE_KEYS.has(key));
}

async function handleMessagesUpsert(sock, { messages, type }) {
  for (const msg of messages) {
    // Message text stays out of this line: it only says what kind of message arrived
    console.log(
      `[whatsapp] ${type}: ${msg.key.fromMe ? 'from you' : 'incoming'}, chat type ${String(msg.key.remoteJid).split('@')[1]}, ` +
        `content [${Object.keys(msg.message || {}).join(', ') || 'none'}]${msg.messageStubType ? `, stub ${msg.messageStubType}` : ''}`
    );
  }
  if (type !== 'notify') return;

  for (const msg of messages) {
    try {
      const remoteJid = msg.key.remoteJid || '';
      if (!remoteJid || remoteJid === 'status@broadcast') continue;

      const isGroup = remoteJid.endsWith('@g.us');

      // Never drop a contact's message silently, or a missing reply is impossible to explain
      const skipVisibly = (reason) => {
        const unreadable = resolveContact(remoteJid, msg.key.senderPn);
        const skipLog = addLogEntry({
          status: 'skipped',
          phone: unreadable.id,
          lid: unreadable.lid || null,
          senderName: msg.pushName || unreadable.id,
          isGroup,
          incomingText: '(no readable text)',
          replyText: null,
          source: null,
          reason
        });
        broadcastEvent('log', skipLog);
      };

      if (!msg.message) {
        if (!msg.key.fromMe && !isGroup) {
          skipVisibly("WhatsApp couldn't decrypt this message on this linked device");
        }
        continue;
      }

      // Never reply to our own messages, but typing in a chat pauses the bot there.
      // The bot's own sends arrive as type 'append', so they never reach this point.
      if (msg.key.fromMe) {
        if (isChatMessage(msg)) {
          const chat = resolveContact(remoteJid);
          recordManualActivity(isGroup ? [remoteJid] : [chat.id, chat.lid]);
          const myText = extractMessageText(msg);
          if (!isGroup && myText) rememberMessage(remoteJid, 'assistant', myText);
          removeDraftsForChat(remoteJid);
        }
        continue;
      }

      const sender = isGroup
        ? resolveContact(msg.key.participant || remoteJid, msg.key.participantPn)
        : resolveContact(remoteJid, msg.key.senderPn);
      const chatKeys = isGroup ? [remoteJid] : [sender.id, sender.lid];
      const senderName = msg.pushName || sender.id;
      const incomingText = extractMessageText(msg);

      if (!incomingText) {
        if (!isGroup && isChatMessage(msg)) {
          skipVisibly('This message has no text, such as a photo, sticker or voice note');
        }
        continue;
      }

      const logFields = {
        phone: sender.id,
        lid: sender.lid || null,
        senderName,
        isGroup,
        incomingText
      };

      const decision = evaluateIncomingMessage({
        phone: sender.id,
        lid: sender.lid,
        chatKeys,
        senderName,
        text: incomingText,
        isGroup
      });

      // Runs alongside any away reply: the draft is your real answer, for you to approve
      if (!isGroup) {
        rememberMessage(remoteJid, 'user', incomingText);
        const config = loadConfig();
        if (decision.draftEligible && config.ai.mode !== 'off') {
          const autoSend = config.ai.mode === 'auto' && config.masterEnabled;
          queueDraft({ chatJid: remoteJid, contactId: sender.id, senderName, incomingText, autoSend });
          // The AI answers instead of the away message
          if (autoSend) continue;
        }
      }

      if (!decision.shouldReply) {
        const skippedLog = addLogEntry({
          ...logFields,
          status: 'skipped',
          replyText: null,
          source: null,
          reason: decision.reason
        });
        broadcastEvent('log', skippedLog);
        continue;
      }

      reserveReply(sender.id);
      try {
        const config = loadConfig();
        const delayMs = Math.max(0, (decision.delaySeconds || 0) * 1000);

        if (config.typingIndicator && delayMs > 0) {
          try {
            await sock.sendPresenceUpdate('composing', remoteJid);
          } catch {}
        }

        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }

        if (config.typingIndicator) {
          try {
            await sock.sendPresenceUpdate('paused', remoteJid);
          } catch {}
        }

        // You may have answered during the delay
        if (getManualPauseRemainingMs(chatKeys) > 0) {
          const cancelledLog = addLogEntry({
            ...logFields,
            status: 'skipped',
            replyText: null,
            source: null,
            reason: 'You replied yourself before the auto-reply went out, so it was cancelled'
          });
          broadcastEvent('log', cancelledLog);
          continue;
        }

        await sock.sendMessage(
          remoteJid,
          { text: decision.replyText },
          { quoted: msg }
        );
        commitReply(sender.id, decision.cooldownKey);

        const sentLog = addLogEntry({
          ...logFields,
          status: 'replied',
          replyText: decision.replyText,
          source: decision.source,
          reason: decision.matchedKeyword ? `Matched keyword "${decision.matchedKeyword}"` : 'Away auto-response'
        });
        broadcastEvent('log', sentLog);
      } catch (err) {
        console.error('Failed to send auto-reply:', err);
        const failedLog = addLogEntry({
          ...logFields,
          status: 'failed',
          replyText: null,
          source: decision.source,
          reason: `Could not send the auto-reply: ${err.message}`
        });
        broadcastEvent('log', failedLog);
      } finally {
        releaseReply(sender.id);
      }
    } catch (err) {
      console.error('Error handling incoming WhatsApp message:', err);
    }
  }
}

module.exports = { handleMessagesUpsert };
