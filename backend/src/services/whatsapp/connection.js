const fs = require('fs');
const QRCode = require('qrcode');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');

const { SESSION_DIR } = require('../../config');
const { broadcastEvent } = require('../../lib/events');
const { normalizePhone, learnContacts } = require('../rules/ruleEngine');
const { warmUpModel } = require('../ai/aiEngine');
const { haltCampaign, getCampaignStatus } = require('../broadcast/bulkEngine');
const { parseRestrictionNotice, recordRestriction } = require('../broadcast/campaignSafety');
const { handleMessagesUpsert } = require('./messageHandler');

let waSocket = null;
let connectionStatus = 'disconnected'; // 'disconnected' | 'connecting' | 'qr_ready' | 'connected'
let latestQrDataUrl = null;
let connectedUser = null;
let lastStatusError = null;
let reconnectTimer = null;

function getStatusSnapshot() {
  return {
    status: connectionStatus,
    qrDataUrl: connectionStatus === 'qr_ready' ? latestQrDataUrl : null,
    user: connectedUser,
    error: lastStatusError
  };
}

const getSocket = () => waSocket;
const isConnected = () => connectionStatus === 'connected';

async function startWhatsAppConnection() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  try {
    connectionStatus = 'connecting';
    lastStatusError = null;
    broadcastEvent('status', getStatusSnapshot());

    if (!fs.existsSync(SESSION_DIR)) {
      fs.mkdirSync(SESSION_DIR, { recursive: true });
    }

    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    let version = [2, 3000, 1015901307];
    try {
      const latest = await fetchLatestBaileysVersion();
      if (latest?.version) version = latest.version;
    } catch {
      // Fallback to default version if offline
    }

    const sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: true,
      // Warnings and errors include messages WhatsApp couldn't decrypt
      logger: pino({ level: 'warn' }),
      browser: ['WhatsApp Chatwise', 'Chrome', '1.0.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false
    });

    waSocket = sock;

    sock.ev.on('creds.update', saveCreds);
    sock.ws.on('CB:notification', (node) => {
      const notice = parseRestrictionNotice(node);
      if (!notice) return;
      const restriction = recordRestriction(notice);
      if (restriction) {
        console.log(`⛔ WhatsApp restricted this number until ${new Date(restriction.until).toLocaleString()}`);
        haltCampaign('WhatsApp restricted this number, so the campaign stopped. Nobody else was messaged.');
        broadcastEvent('bulk_status', getCampaignStatus());
      }
      broadcastEvent('restriction', restriction);
    });
    sock.ev.on('contacts.upsert', learnContacts);
    sock.ev.on('contacts.update', learnContacts);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          latestQrDataUrl = await QRCode.toDataURL(qr, {
            margin: 2,
            width: 280,
            color: {
              dark: '#0b141a',
              light: '#ffffff'
            }
          });
          connectionStatus = 'qr_ready';
          broadcastEvent('status', getStatusSnapshot());
        } catch (err) {
          console.error('QR generation error:', err);
        }
      }

      if (connection === 'open') {
        connectionStatus = 'connected';
        latestQrDataUrl = null;
        lastStatusError = null;
        connectedUser = {
          id: sock.user?.id || '',
          phone: normalizePhone(sock.user?.id || ''),
          name: sock.user?.name || 'Linked WhatsApp Account'
        };
        console.log(`✅ Connected to WhatsApp as ${connectedUser.name} (${connectedUser.phone})`);
        broadcastEvent('status', getStatusSnapshot());
        warmUpModel();
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

        const halted = haltCampaign(
          statusCode === DisconnectReason.loggedOut
            ? 'WhatsApp removed this linked device, so the campaign stopped. Nobody else was messaged.'
            : 'WhatsApp disconnected, so the campaign stopped. Nobody else was messaged.'
        );
        if (halted) broadcastEvent('bulk_status', getCampaignStatus());

        latestQrDataUrl = null;
        connectedUser = null;
        connectionStatus = 'disconnected';
        lastStatusError = lastDisconnect?.error?.message || null;
        broadcastEvent('status', getStatusSnapshot());

        if (statusCode === DisconnectReason.loggedOut) {
          console.log('⚠️ Logged out from WhatsApp. Clearing saved session credentials...');
          try {
            fs.rmSync(SESSION_DIR, { recursive: true, force: true });
          } catch {}
          reconnectTimer = setTimeout(() => startWhatsAppConnection(), 2000);
        } else if (shouldReconnect) {
          reconnectTimer = setTimeout(() => startWhatsAppConnection(), 4000);
        }
      }
    });

    sock.ev.on('messages.upsert', (event) => handleMessagesUpsert(sock, event));
  } catch (err) {
    connectionStatus = 'disconnected';
    lastStatusError = err.message;
    broadcastEvent('status', getStatusSnapshot());
  }
}

async function reconnectWhatsApp() {
  if (waSocket) {
    try {
      waSocket.end(undefined);
    } catch {}
    waSocket = null;
  }
  await startWhatsAppConnection();
}

async function unlinkWhatsApp() {
  if (waSocket) {
    try {
      await waSocket.logout();
    } catch {}
    try {
      waSocket.end(undefined);
    } catch {}
    waSocket = null;
  }
  if (fs.existsSync(SESSION_DIR)) {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
  }
  connectionStatus = 'disconnected';
  latestQrDataUrl = null;
  connectedUser = null;
  broadcastEvent('status', getStatusSnapshot());
  setTimeout(() => startWhatsAppConnection(), 1000);
}

module.exports = {
  startWhatsAppConnection,
  reconnectWhatsApp,
  unlinkWhatsApp,
  getStatusSnapshot,
  getSocket,
  isConnected
};
