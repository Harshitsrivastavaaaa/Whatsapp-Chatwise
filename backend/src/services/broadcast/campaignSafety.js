const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('../../config');
const { writeJsonAtomic } = require('../../lib/jsonStore');

const RESTRICTION_PATH = path.join(DATA_DIR, 'restriction.json');
const PROGRESS_PATH = path.join(DATA_DIR, 'campaign_progress.json');

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function removeFile(filePath) {
  fs.rmSync(filePath, { force: true });
}

// --- WhatsApp restrictions ---

/**
 * Finds a messaging restriction in a raw WhatsApp notification. Baileys drops this notice as
 * "invalid", so the app reads it directly. Returns { active, until } or null for anything else.
 */
function parseRestrictionNotice(node) {
  if (node?.attrs?.type !== 'mex' || !Array.isArray(node.content)) return null;
  for (const child of node.content) {
    if (!child?.content || typeof child.content === 'string' || Array.isArray(child.content)) continue;
    let payload;
    try {
      payload = JSON.parse(Buffer.from(child.content).toString());
    } catch {
      continue;
    }
    const notice = payload?.data?.xwa2_notify_account_reachout_timelock;
    if (!notice) continue;
    const seconds = Number(notice.time_enforcement_ends);
    return {
      active: notice.is_active === true,
      until: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null
    };
  }
  return null;
}

/** The current restriction, or null. An expired one clears itself. */
function getRestriction(now = Date.now()) {
  const saved = readJson(RESTRICTION_PATH);
  if (!saved) return null;
  if (saved.until <= now) {
    removeFile(RESTRICTION_PATH);
    return null;
  }
  return saved;
}

function recordRestriction({ active, until }, now = Date.now()) {
  if (!active || !until || until <= now) {
    removeFile(RESTRICTION_PATH);
    return null;
  }
  const restriction = { until, detectedAt: new Date(now).toISOString() };
  writeJsonAtomic(RESTRICTION_PATH, restriction);
  return restriction;
}

// --- Saved campaign progress ---

function loadProgress() {
  return readJson(PROGRESS_PATH);
}

function saveProgress(progress) {
  writeJsonAtomic(PROGRESS_PATH, { ...progress, updatedAt: new Date().toISOString() });
}

function startProgress({ name, template, hasImage, recipients }) {
  const progress = {
    id: `progress-${Date.now()}`,
    name,
    template,
    hasImage: Boolean(hasImage),
    createdAt: new Date().toISOString(),
    recipients: recipients.map((recipient) => ({
      phone: recipient.phone,
      name: recipient.name || '',
      custom1: recipient.custom1 || '',
      custom2: recipient.custom2 || '',
      status: 'pending'
    }))
  };
  saveProgress(progress);
  return progress.id;
}

function markProgress(id, phone, status, error = null) {
  const progress = loadProgress();
  if (!progress || progress.id !== id) return;
  const recipient = progress.recipients?.find((entry) => entry.phone === phone);
  if (!recipient) return;
  Object.assign(recipient, { status, error, at: new Date().toISOString() });
  saveProgress(progress);
}

const isUnsent = (recipient) => recipient.status !== 'sent';

function getProgressSummary() {
  const progress = loadProgress();
  if (!progress) return null;

  // An older campaign that only left totals behind, until its list is pasted back in
  if (progress.legacy) {
    return { id: progress.id, name: progress.name, legacy: true, total: progress.total, sent: progress.sent, remaining: progress.total - progress.sent };
  }

  const remaining = progress.recipients.filter(isUnsent).length;
  if (!remaining) return null;
  return {
    id: progress.id,
    name: progress.name,
    legacy: false,
    total: progress.recipients.length,
    sent: progress.recipients.length - remaining,
    failed: progress.recipients.filter((recipient) => recipient.status === 'failed').length,
    remaining,
    hasImage: progress.hasImage
  };
}

/** The next people to message, as recipient-list text. Nobody who was already sent to is included. */
function getNextBatch(count) {
  const progress = loadProgress();
  if (!progress || progress.legacy) throw new Error('There is no saved campaign to continue');
  const batch = progress.recipients.filter(isUnsent).slice(0, Math.max(1, count));
  if (!batch.length) throw new Error('Everyone in this campaign has been sent to');
  return {
    resumeId: progress.id,
    count: batch.length,
    template: progress.template || '',
    text: batch.map((r) => [r.phone, r.name, r.custom1, r.custom2].join(', ').replace(/(, )+$/, '')).join('\n')
  };
}

/**
 * Rebuilds a legacy campaign from its original list. The count has to match exactly:
 * skipping the wrong people could message someone twice.
 */
function importLegacyList(recipients) {
  const progress = loadProgress();
  if (!progress?.legacy) throw new Error('There is no older campaign waiting for its list');
  if (recipients.length !== progress.total) {
    throw new Error(`This list has ${recipients.length} numbers, but the campaign had ${progress.total}. Paste the exact original list, in the same order.`);
  }
  saveProgress({
    id: progress.id,
    name: progress.name,
    template: '',
    hasImage: true,
    createdAt: progress.createdAt,
    recipients: recipients.map((recipient, index) => ({
      phone: recipient.phone,
      name: recipient.name || '',
      custom1: recipient.custom1 || '',
      custom2: recipient.custom2 || '',
      status: index < progress.sent ? 'sent' : 'pending'
    }))
  });
}

function clearProgress() {
  removeFile(PROGRESS_PATH);
}

module.exports = {
  parseRestrictionNotice,
  getRestriction,
  recordRestriction,
  loadProgress,
  startProgress,
  markProgress,
  getProgressSummary,
  getNextBatch,
  importLegacyList,
  clearProgress
};
