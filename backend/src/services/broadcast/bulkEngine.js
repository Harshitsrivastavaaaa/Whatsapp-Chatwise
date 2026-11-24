const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { DATA_DIR } = require('../../config');
const { normalizePhone } = require('../rules/ruleEngine');
const { saveFile, readFile, deleteFile } = require('../storage/fileStorage');
const { getRestriction, loadProgress, startProgress, markProgress } = require('./campaignSafety');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// WhatsApp cuts off longer captions
const MAX_CAPTION_CHARS = 1024;
// Repeated failures usually mean something is wrong with the account, so don't keep pushing
const MAX_FAILURES_IN_A_ROW = 3;

const CAMPAIGNS_PATH = path.join(DATA_DIR, 'bulk_campaigns.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadSavedCampaigns() {
  ensureDataDir();
  if (!fs.existsSync(CAMPAIGNS_PATH)) {
    return [];
  }
  try {
    return JSON.parse(fs.readFileSync(CAMPAIGNS_PATH, 'utf8'));
  } catch {
    return [];
  }
}

function saveCampaignRecord(record) {
  ensureDataDir();
  const list = loadSavedCampaigns();
  list.unshift(record);
  const trimmed = list.slice(0, 50); // Keep last 50 campaigns
  fs.writeFileSync(CAMPAIGNS_PATH, JSON.stringify(trimmed, null, 2), 'utf8');
}

/**
 * Resolves spintax strings like {Hello|Hi|Hey} randomly
 */
function resolveSpintax(text) {
  if (!text) return '';
  let prev;
  let current = String(text);
  const regex = /\{([^{}]+)\}/g;
  do {
    prev = current;
    current = current.replace(regex, (match, choices) => {
      if (!choices.includes('|')) return match; // Keep {name}, {phone} etc.
      const parts = choices.split('|');
      const pick = parts[Math.floor(Math.random() * parts.length)];
      return pick;
    });
  } while (current !== prev);
  return current;
}

/**
 * Formats a message with recipient-specific placeholders and spintax
 */
function formatBulkMessage(template, recipient) {
  let resolved = resolveSpintax(template);
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString();
  const randomCode = Math.random().toString(36).substring(2, 7).toUpperCase();

  const name = recipient.name || 'there';
  const firstName = name.split(' ')[0] || name;

  return resolved
    .replace(/\{name\}/gi, name)
    .replace(/\{first_name\}/gi, firstName)
    .replace(/\{phone\}/gi, recipient.phone || '')
    .replace(/\{time\}/gi, timeStr)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{random_code\}/gi, randomCode)
    .replace(/\{custom1\}/gi, recipient.custom1 || '')
    .replace(/\{custom2\}/gi, recipient.custom2 || '')
    .replace(/\{var1\}/gi, recipient.custom1 || '')
    .replace(/\{var2\}/gi, recipient.custom2 || '');
}

/**
 * Parses raw input (CSV or line-separated) into recipient objects
 */
function parseRecipientsList(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return [];
  const lines = rawInput.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const recipients = [];
  const seenPhones = new Set();

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];

    // Check if header row like "phone,name" or "number,contact"
    if (idx === 0 && (line.toLowerCase().startsWith('phone') || line.toLowerCase().startsWith('number') || line.toLowerCase().startsWith('mobile'))) {
      continue;
    }

    // Try CSV or Tab or Semicolon or Comma separation
    let parts = [];
    if (line.includes('\t')) {
      parts = line.split('\t').map((p) => p.trim());
    } else if (line.includes(',')) {
      parts = line.split(',').map((p) => p.trim());
    } else if (line.includes(';')) {
      parts = line.split(';').map((p) => p.trim());
    } else {
      parts = [line];
    }

    const rawPhone = parts[0] || '';
    const cleanPhone = normalizePhone(rawPhone);

    if (!cleanPhone || cleanPhone.length < 7) {
      continue; // Skip invalid phone numbers
    }

    // Deduplicate within the same list
    if (seenPhones.has(cleanPhone)) {
      continue;
    }
    seenPhones.add(cleanPhone);

    const name = parts[1] || '';
    const custom1 = parts[2] || '';
    const custom2 = parts[3] || '';

    recipients.push({
      phone: cleanPhone,
      rawPhone,
      name,
      custom1,
      custom2
    });
  }

  return recipients;
}

// Active Campaign State
let activeCampaign = {
  id: null,
  name: 'No active campaign',
  status: 'idle', // 'idle' | 'running' | 'paused' | 'stopped' | 'completed'
  total: 0,
  sent: 0,
  failed: 0,
  currentIndex: 0,
  startedAt: null,
  completedAt: null,
  currentRecipient: null,
  infoMessage: '',
  logs: []
};

let campaignAbortSignal = false;
let campaignPauseSignal = false;
let campaignResumeResolver = null;
let campaignHaltReason = null;

function getCampaignStatus() {
  return {
    ...activeCampaign,
    progressPercent: activeCampaign.total > 0
      ? Math.round(((activeCampaign.sent + activeCampaign.failed) / activeCampaign.total) * 100)
      : 0
  };
}

function pauseCampaign() {
  if (activeCampaign.status === 'running') {
    activeCampaign.status = 'paused';
    campaignPauseSignal = true;
    activeCampaign.infoMessage = 'Campaign paused by user';
    return true;
  }
  return false;
}

function resumeCampaign() {
  if (activeCampaign.status === 'paused') {
    activeCampaign.status = 'running';
    campaignPauseSignal = false;
    activeCampaign.infoMessage = 'Resuming campaign...';
    if (campaignResumeResolver) {
      campaignResumeResolver();
      campaignResumeResolver = null;
    }
    return true;
  }
  return false;
}

function stopCampaign() {
  if (activeCampaign.status === 'running' || activeCampaign.status === 'paused') {
    campaignAbortSignal = true;
    activeCampaign.status = 'stopped';
    activeCampaign.infoMessage = 'Campaign stopped by user';
    if (campaignResumeResolver) {
      campaignResumeResolver();
      campaignResumeResolver = null;
    }
    return true;
  }
  return false;
}

/** Stops a running campaign for a safety reason, leaving everyone unsent for later. */
function haltCampaign(reason) {
  if (activeCampaign.status !== 'running' && activeCampaign.status !== 'paused') return false;
  campaignAbortSignal = true;
  campaignHaltReason = reason;
  activeCampaign.status = 'stopped';
  activeCampaign.infoMessage = reason;
  if (campaignResumeResolver) {
    campaignResumeResolver();
    campaignResumeResolver = null;
  }
  return true;
}

function clearBulkLogs() {
  activeCampaign.logs = [];
}

// The image waiting to go out with the next campaign. Saved in storage/uploads/campaign, so it survives a restart.
const IMAGE_AREA = 'campaign';
const IMAGE_FILE = 'current-image';
const IMAGE_INFO_FILE = 'current-image.json';

function loadStoredCampaignImage() {
  const buffer = readFile(IMAGE_AREA, IMAGE_FILE);
  const info = readFile(IMAGE_AREA, IMAGE_INFO_FILE);
  if (!buffer || !info) return null;
  try {
    const saved = JSON.parse(info.toString());
    return { ...saved, buffer, jpegThumbnail: Buffer.from(saved.jpegThumbnail, 'base64') };
  } catch {
    return null;
  }
}

let campaignImage = loadStoredCampaignImage();

// Checks the file's actual contents, because a name or a browser's label can be wrong
function detectImageType(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

async function setCampaignImage(buffer, name = 'image') {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Choose an image first');
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error('This image is too large. The limit is 5 MB.');
  const mimetype = detectImageType(buffer);
  if (!mimetype) throw new Error('Only JPG and PNG images can be sent.');

  // Done once here, not per recipient. Decoding also catches damaged files before a campaign starts.
  let width;
  let height;
  let jpegThumbnail;
  try {
    ({ width, height } = await sharp(buffer).metadata());
    jpegThumbnail = await sharp(buffer).resize(32).jpeg({ quality: 50 }).toBuffer();
  } catch {
    throw new Error("This image is damaged and can't be read.");
  }

  const info = { id: `img-${Date.now()}`, name, mimetype, width, height, bytes: buffer.length };
  campaignImage = { ...info, buffer, jpegThumbnail };
  saveFile(IMAGE_AREA, IMAGE_FILE, buffer);
  saveFile(IMAGE_AREA, IMAGE_INFO_FILE, JSON.stringify({ ...info, jpegThumbnail: jpegThumbnail.toString('base64') }));
  return info;
}

function clearCampaignImage() {
  campaignImage = null;
  deleteFile(IMAGE_AREA, IMAGE_FILE);
  deleteFile(IMAGE_AREA, IMAGE_INFO_FILE);
}

function getCampaignImageInfo() {
  if (!campaignImage) return null;
  const { id, name, mimetype, width, height, bytes } = campaignImage;
  return { id, name, mimetype, width, height, bytes };
}

function getCampaignImageFile() {
  return campaignImage && { buffer: campaignImage.buffer, mimetype: campaignImage.mimetype };
}

/**
 * Executes a bulk sending campaign
 */
async function startBulkCampaign({
  name = 'Bulk Broadcast',
  rawRecipients = '',
  template = '',
  minDelay = 3,
  maxDelay = 7,
  typingSimulation = true,
  batchSize = 20,
  batchPauseSeconds = 25,
  dryRun = false,
  imageId = null,
  resumeId = null,
  isConnected = null,
  getSocket,
  broadcastEvent
}) {
  if (activeCampaign.status === 'running' || activeCampaign.status === 'paused') {
    throw new Error('A campaign is already running or paused. Please stop it first.');
  }

  const restriction = getRestriction();
  if (restriction && !dryRun) {
    throw new Error(`WhatsApp has restricted this number until ${new Date(restriction.until).toLocaleString()}. Sending is blocked until then.`);
  }

  const recipients = parseRecipientsList(rawRecipients);
  if (!recipients.length) {
    throw new Error('No valid recipient phone numbers found in input.');
  }

  if (!template || !template.trim()) {
    throw new Error('Message template cannot be empty.');
  }

  if (imageId && imageId !== campaignImage?.id) {
    throw new Error('The image is no longer available. Please choose it again.');
  }
  // Held here so a new upload can't change a campaign that's already running
  const image = imageId ? campaignImage : null;

  if (image) {
    const longest = recipients.reduce((max, recipient) => Math.max(max, formatBulkMessage(template, recipient).length), 0);
    if (longest > MAX_CAPTION_CHARS) {
      throw new Error(`With an image, the message can be at most ${MAX_CAPTION_CHARS} characters. Yours reaches ${longest}.`);
    }
  }

  if (resumeId && loadProgress()?.id !== resumeId) {
    throw new Error('The saved progress for this campaign is gone. Check your list before sending.');
  }

  campaignAbortSignal = false;
  campaignPauseSignal = false;
  campaignResumeResolver = null;
  campaignHaltReason = null;

  // Test runs send nothing, so they don't count as progress
  const progressId = dryRun ? null : resumeId || startProgress({ name, template, hasImage: Boolean(image), recipients });

  const campaignId = `cmp-${Date.now()}`;
  activeCampaign = {
    id: campaignId,
    name: name.trim() || 'Bulk Broadcast',
    status: 'running',
    total: recipients.length,
    sent: 0,
    failed: 0,
    currentIndex: 0,
    startedAt: new Date().toISOString(),
    completedAt: null,
    currentRecipient: null,
    infoMessage: 'Starting campaign...',
    dryRun: Boolean(dryRun),
    hasImage: Boolean(image),
    logs: []
  };

  broadcastEvent('bulk_status', getCampaignStatus());

  // Run in asynchronous worker
  (async () => {
    let failuresInARow = 0;
    try {
      for (let i = 0; i < recipients.length; i++) {
        // Check if stopped
        if (campaignAbortSignal) {
          activeCampaign.status = 'stopped';
          activeCampaign.infoMessage = campaignHaltReason || `Campaign stopped at ${i}/${recipients.length}`;
          break;
        }

        // Check if paused
        if (campaignPauseSignal) {
          activeCampaign.status = 'paused';
          activeCampaign.infoMessage = `Campaign paused at ${i}/${recipients.length}`;
          broadcastEvent('bulk_status', getCampaignStatus());
          await new Promise((resolve) => {
            campaignResumeResolver = resolve;
          });
          if (campaignAbortSignal) {
            activeCampaign.status = 'stopped';
            break;
          }
        }

        if (!dryRun && isConnected && !isConnected()) {
          haltCampaign('WhatsApp is not connected, so the campaign stopped. Nobody else was messaged.');
          break;
        }

        activeCampaign.currentIndex = i + 1;
        const recipient = recipients[i];
        activeCampaign.currentRecipient = recipient;

        // Batch pause
        if (i > 0 && batchSize > 0 && i % batchSize === 0) {
          const pauseSec = Math.max(5, batchPauseSeconds);
          activeCampaign.infoMessage = `Pausing for ${pauseSec}s after ${i} messages...`;
          broadcastEvent('bulk_status', getCampaignStatus());
          for (let p = 0; p < pauseSec; p++) {
            if (campaignAbortSignal) break;
            await new Promise((r) => setTimeout(r, 1000));
          }
          if (campaignAbortSignal) break;
        }

        const messageToSend = formatBulkMessage(template, recipient);
        const startTime = Date.now();
        let success = false;
        let errorMessage = null;

        const sock = getSocket ? getSocket() : null;

        if (dryRun) {
          // Simulation / Test Run
          await new Promise((r) => setTimeout(r, 800));
          success = true;
        } else {
          // Real WhatsApp Send
          if (!sock || !sock.user) {
            success = false;
            errorMessage = 'WhatsApp is not connected. Link a device or check Test Mode.';
          } else {
            try {
              const remoteJid = `${recipient.phone}@s.whatsapp.net`;

              // Natural typing presence simulation
              if (typingSimulation) {
                try {
                  await sock.sendPresenceUpdate('composing', remoteJid);
                  const typingDelay = Math.min(2500, Math.max(1000, messageToSend.length * 25));
                  await new Promise((r) => setTimeout(r, typingDelay));
                  await sock.sendPresenceUpdate('paused', remoteJid);
                } catch {
                  // Non-fatal if presence update fails
                }
              }

              await sock.sendMessage(
                remoteJid,
                image
                  ? {
                      image: image.buffer,
                      mimetype: image.mimetype,
                      caption: messageToSend,
                      jpegThumbnail: image.jpegThumbnail,
                      width: image.width,
                      height: image.height
                    }
                  : { text: messageToSend }
              );
              success = true;
            } catch (err) {
              success = false;
              errorMessage = err.message || 'Failed to send WhatsApp message';
            }
          }
        }

        const durationMs = Date.now() - startTime;
        const logItem = {
          id: `bulk-log-${Date.now()}-${i}`,
          index: i + 1,
          phone: recipient.phone,
          name: recipient.name || '',
          message: messageToSend,
          hasImage: Boolean(image),
          status: success ? (dryRun ? 'simulated' : 'sent') : 'failed',
          error: errorMessage,
          durationMs,
          timestamp: new Date().toISOString()
        };

        if (success) {
          activeCampaign.sent++;
          failuresInARow = 0;
        } else {
          activeCampaign.failed++;
          failuresInARow++;
        }
        if (progressId) markProgress(progressId, recipient.phone, success ? 'sent' : 'failed', errorMessage);

        activeCampaign.logs.unshift(logItem);
        activeCampaign.infoMessage = success
          ? `Sent to +${recipient.phone} (${activeCampaign.sent}/${activeCampaign.total})`
          : `Failed for +${recipient.phone}: ${errorMessage}`;

        broadcastEvent('bulk_item', { logItem, status: getCampaignStatus() });

        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
          haltCampaign(`Stopped after ${MAX_FAILURES_IN_A_ROW} failed sends in a row. Check your WhatsApp account before trying again.`);
          break;
        }

        // Delay before the next message (randomized between minDelay and maxDelay)
        if (i < recipients.length - 1 && !campaignAbortSignal) {
          const effectiveMin = Math.max(1, minDelay);
          const effectiveMax = Math.max(effectiveMin, maxDelay);
          const delaySec = effectiveMin + Math.random() * (effectiveMax - effectiveMin);
          const delayMs = Math.round(delaySec * 1000);

          activeCampaign.infoMessage = `Waiting ${(delaySec).toFixed(1)}s before next contact...`;
          broadcastEvent('bulk_status', getCampaignStatus());

          // Sleep in small slices so abort/pause is responsive
          const sliceCount = Math.ceil(delayMs / 250);
          for (let s = 0; s < sliceCount; s++) {
            if (campaignAbortSignal) break;
            await new Promise((r) => setTimeout(r, 250));
          }
        }
      }

      if (!campaignAbortSignal) {
        activeCampaign.status = 'completed';
        activeCampaign.infoMessage = `Campaign completed! ${activeCampaign.sent} sent, ${activeCampaign.failed} failed.`;
      }
    } catch (err) {
      activeCampaign.status = 'failed';
      activeCampaign.infoMessage = `Campaign encountered an error: ${err.message}`;
    } finally {
      activeCampaign.completedAt = new Date().toISOString();
      activeCampaign.currentRecipient = null;
      saveCampaignRecord({
        id: activeCampaign.id,
        name: activeCampaign.name,
        total: activeCampaign.total,
        sent: activeCampaign.sent,
        failed: activeCampaign.failed,
        startedAt: activeCampaign.startedAt,
        completedAt: activeCampaign.completedAt,
        dryRun: activeCampaign.dryRun,
        hasImage: activeCampaign.hasImage
      });
      broadcastEvent('bulk_status', getCampaignStatus());
    }
  })();

  return getCampaignStatus();
}

module.exports = {
  parseRecipientsList,
  resolveSpintax,
  formatBulkMessage,
  startBulkCampaign,
  pauseCampaign,
  resumeCampaign,
  stopCampaign,
  getCampaignStatus,
  haltCampaign,
  clearBulkLogs,
  loadSavedCampaigns,
  setCampaignImage,
  clearCampaignImage,
  getCampaignImageInfo,
  getCampaignImageFile,
  loadStoredCampaignImage
};
