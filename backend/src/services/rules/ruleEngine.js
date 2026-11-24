const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('../../config');
const { ensureDir, writeJsonAtomic } = require('../../lib/jsonStore');

const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const LOGS_PATH = path.join(DATA_DIR, 'logs.json');
const STATE_PATH = path.join(DATA_DIR, 'state.json');

const DEFAULT_CONFIG = {
  masterEnabled: true,
  dmOnly: true,
  typingIndicator: true,
  defaultDelaySeconds: 2,
  manualPauseMinutes: 30, // Stay quiet in a chat for this long after you type in it yourself
  contactCooldownSeconds: 0, // Minimum gap between any two auto-replies to one contact
  ai: {
    mode: 'off', // 'off' | 'draft' (you approve each reply in the dashboard) | 'auto' (the local model's reply is sent by itself)
    model: 'gemma2:2b',
    persona: 'Friendly and casual. Keep replies short.',
    knowledge: ''
  },
  contactFilter: {
    mode: 'blacklist', // 'all' | 'whitelist' | 'blacklist'
    whitelist: [
      // { phone: '919876543210', label: 'Best Friend' }
    ],
    blacklist: [
      // { phone: '911234567890', label: 'Do Not Auto-Reply' }
    ]
  },
  awayMode: {
    enabled: true,
    scheduleEnabled: false,
    startTime: '22:00',
    endTime: '08:00',
    cooldownMinutes: 30,
    message: "Hi {name}! 👋 I'm currently away from my phone right now. I've received your message and will get back to you as soon as I'm available."
  },
  rules: [
    {
      id: 'rule-1',
      name: 'Greeting / Hello',
      enabled: true,
      keywords: ['hi', 'hello', 'hey'],
      matchType: 'exact',
      replyText: 'Hey {name}! 👋 How can I help you today?',
      cooldownMinutes: 10
    },
    {
      id: 'rule-2',
      name: 'Busy / Meeting Check',
      enabled: true,
      keywords: ['are you free', 'call me', 'urgent'],
      matchType: 'contains',
      replyText: "Hi {name}, I'm tied up at the moment. If it's urgent, please give me a direct phone call—otherwise I'll text you back shortly!",
      cooldownMinutes: 15
    },
    {
      id: 'rule-3',
      name: 'Location / Address',
      enabled: false,
      keywords: ['where are you', 'location', 'address'],
      matchType: 'contains',
      replyText: 'Hi {name}, I will share my live location with you as soon as I check my phone!',
      cooldownMinutes: 30
    }
  ]
};

// Cooldowns, manual pauses and LID lookups survive restarts via data/state.json
// cooldownMap: `${contactId}:rule:${ruleId}` | `${contactId}:away` | `${contactId}:any` -> last sent timestampMs
// manualPauseMap: chat key -> timestampMs you last typed there
// lidToPhone: hidden WhatsApp LID digits -> real phone digits
const cooldownMap = new Map();
const manualPauseMap = new Map();
const lidToPhone = new Map();

// Contacts with a reply waiting out its typing delay, so a second message can't trigger a double reply
const pendingReplies = new Set();

const STATE_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const ensureDataDir = () => ensureDir(DATA_DIR);

function loadState() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    for (const [key, ts] of Object.entries(saved.cooldowns || {})) cooldownMap.set(key, ts);
    for (const [key, ts] of Object.entries(saved.manualPauses || {})) manualPauseMap.set(key, ts);
    for (const [lid, phone] of Object.entries(saved.lidToPhone || {})) lidToPhone.set(lid, phone);
  } catch {
    // No saved state yet, or unreadable: start fresh
  }
}

function saveState() {
  const cutoff = Date.now() - STATE_MAX_AGE_MS;
  for (const map of [cooldownMap, manualPauseMap]) {
    for (const [key, ts] of map) {
      if (ts < cutoff) map.delete(key);
    }
  }
  writeJsonAtomic(STATE_PATH, {
    cooldowns: Object.fromEntries(cooldownMap),
    manualPauses: Object.fromEntries(manualPauseMap),
    lidToPhone: Object.fromEntries(lidToPhone)
  });
}

loadState();

function loadConfig() {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
    return structuredClone(DEFAULT_CONFIG);
  }
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      contactFilter: {
        ...DEFAULT_CONFIG.contactFilter,
        ...(parsed.contactFilter || {})
      },
      awayMode: {
        ...DEFAULT_CONFIG.awayMode,
        ...(parsed.awayMode || {})
      },
      ai: {
        ...DEFAULT_CONFIG.ai,
        ...(parsed.ai || {})
      },
      rules: Array.isArray(parsed.rules) ? parsed.rules : DEFAULT_CONFIG.rules
    };
  } catch (err) {
    console.error('Failed to read config.json, using defaults:', err.message);
    return structuredClone(DEFAULT_CONFIG);
  }
}

function saveConfig(newConfig) {
  writeJsonAtomic(CONFIG_PATH, newConfig);
  return newConfig;
}

function assertNumberInRange(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be a number from ${min} to ${max}`);
  }
  return value;
}

function assertBoolean(value, label) {
  if (typeof value !== 'boolean') throw new Error(`${label} must be true or false`);
  return value;
}

function assertTime(value, label) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error(`${label} must be a time like 22:00`);
  }
  return value;
}

// Small models run with a small context window, so these have to stay short
const AI_PERSONA_MAX_CHARS = 500;
const AI_KNOWLEDGE_MAX_CHARS = 1500;

function assertTextLength(value, label, max) {
  if (typeof value !== 'string' || value.length > max) {
    throw new Error(`${label} must be text of at most ${max} characters`);
  }
  return value;
}

function sanitizeRule(rule, index) {
  const label = `Rule ${index + 1}`;
  if (!rule || typeof rule !== 'object') throw new Error(`${label} is not valid`);
  if (typeof rule.id !== 'string' || !rule.id.trim()) throw new Error(`${label} needs an id`);
  if (typeof rule.name !== 'string' || !rule.name.trim()) throw new Error(`${label} needs a name`);
  if (typeof rule.replyText !== 'string' || !rule.replyText.trim()) throw new Error(`${label} needs a reply message`);
  if (!MATCH_TYPES.includes(rule.matchType)) throw new Error(`${label} has an unknown match type`);

  const keywords = Array.isArray(rule.keywords)
    ? rule.keywords.filter((k) => typeof k === 'string' && k.trim())
    : [];
  if (!keywords.length) throw new Error(`${label} needs at least one keyword`);

  if (rule.matchType === 'regex') {
    for (const kw of keywords) {
      try {
        new RegExp(kw, 'i');
      } catch (err) {
        throw new Error(`${label} has an invalid regex "${kw}": ${err.message}`);
      }
    }
  }

  const clean = {
    id: rule.id,
    name: rule.name,
    enabled: assertBoolean(rule.enabled ?? true, `${label} enabled`),
    keywords,
    matchType: rule.matchType,
    replyText: rule.replyText,
    cooldownMinutes: assertNumberInRange(rule.cooldownMinutes ?? 0, `${label} cooldown`, 0, 1440)
  };
  if (rule.delaySeconds !== undefined) {
    clean.delaySeconds = assertNumberInRange(rule.delaySeconds, `${label} delay`, 0, 30);
  }
  return clean;
}

function sanitizeContactList(list, label) {
  if (!Array.isArray(list)) throw new Error(`${label} must be a list`);
  return list.map((item) => {
    const phone = normalizePhone(item?.phone);
    if (!phone) throw new Error(`${label} contains an entry without a phone number`);
    return { phone, label: typeof item.label === 'string' ? item.label : '' };
  });
}

/**
 * Merges a partial settings update into the current config, rejecting anything invalid.
 * Unknown top-level keys are dropped. Throws an Error with a user-readable message.
 */
function applyConfigPatch(current, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new Error('Settings update must be an object');
  }
  const next = { ...current };

  if ('masterEnabled' in patch) next.masterEnabled = assertBoolean(patch.masterEnabled, 'Auto-Reply switch');
  if ('dmOnly' in patch) next.dmOnly = assertBoolean(patch.dmOnly, 'Direct Chats Only');
  if ('typingIndicator' in patch) next.typingIndicator = assertBoolean(patch.typingIndicator, 'Typing Indicator');
  if ('defaultDelaySeconds' in patch) {
    next.defaultDelaySeconds = assertNumberInRange(patch.defaultDelaySeconds, 'Reply Delay', 0, 30);
  }
  if ('manualPauseMinutes' in patch) {
    next.manualPauseMinutes = assertNumberInRange(patch.manualPauseMinutes, 'Pause When You Chat', 0, 1440);
  }
  if ('contactCooldownSeconds' in patch) {
    next.contactCooldownSeconds = assertNumberInRange(patch.contactCooldownSeconds, 'Gap Between Replies', 0, 3600);
  }

  if ('awayMode' in patch) {
    const away = { ...current.awayMode, ...patch.awayMode };
    next.awayMode = {
      enabled: assertBoolean(away.enabled, 'Away mode switch'),
      scheduleEnabled: assertBoolean(away.scheduleEnabled, 'Away schedule switch'),
      startTime: assertTime(away.startTime, 'Away start time'),
      endTime: assertTime(away.endTime, 'Away end time'),
      cooldownMinutes: assertNumberInRange(away.cooldownMinutes, 'Away cooldown', 0, 1440),
      message: String(away.message ?? '')
    };
    if (next.awayMode.enabled && !next.awayMode.message.trim()) {
      throw new Error('Away message cannot be empty while away mode is on');
    }
  }

  if ('ai' in patch) {
    const ai = { ...current.ai, ...patch.ai };
    if (!['off', 'draft', 'auto'].includes(ai.mode)) throw new Error('AI mode is not valid');
    if (typeof ai.model !== 'string' || !/^[\w.:/-]{1,100}$/.test(ai.model)) {
      throw new Error('AI model name is not valid');
    }
    next.ai = {
      mode: ai.mode,
      model: ai.model,
      persona: assertTextLength(ai.persona, 'AI persona', AI_PERSONA_MAX_CHARS),
      knowledge: assertTextLength(ai.knowledge, 'AI knowledge', AI_KNOWLEDGE_MAX_CHARS)
    };
  }

  if ('contactFilter' in patch) {
    const filter = { ...current.contactFilter, ...patch.contactFilter };
    if (!['all', 'whitelist', 'blacklist'].includes(filter.mode)) {
      throw new Error('Reply Filter Mode is not valid');
    }
    next.contactFilter = {
      mode: filter.mode,
      whitelist: sanitizeContactList(filter.whitelist, 'Whitelist'),
      blacklist: sanitizeContactList(filter.blacklist, 'Blacklist')
    };
  }

  if ('rules' in patch) {
    if (!Array.isArray(patch.rules)) throw new Error('Rules must be a list');
    next.rules = patch.rules.map(sanitizeRule);
    const ids = new Set(next.rules.map((r) => r.id));
    if (ids.size !== next.rules.length) throw new Error('Two rules share the same id');
  }

  return next;
}

function loadLogs() {
  ensureDataDir();
  if (!fs.existsSync(LOGS_PATH)) {
    fs.writeFileSync(LOGS_PATH, JSON.stringify([], null, 2), 'utf8');
    return [];
  }
  try {
    return JSON.parse(fs.readFileSync(LOGS_PATH, 'utf8'));
  } catch {
    return [];
  }
}

function addLogEntry(entry) {
  const logs = loadLogs();
  const fullEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry
  };
  logs.unshift(fullEntry);
  writeJsonAtomic(LOGS_PATH, logs.slice(0, 200));
  return fullEntry;
}

function clearLogs() {
  ensureDataDir();
  fs.writeFileSync(LOGS_PATH, JSON.stringify([], null, 2), 'utf8');
  resetCooldowns();
}

function normalizePhone(input) {
  if (!input) return '';
  // Strip @s.whatsapp.net, :device, +, spaces, dashes
  const beforeAt = String(input).split('@')[0].split(':')[0];
  return beforeAt.replace(/\D/g, '');
}

function phonesMatch(phoneA, phoneB) {
  const a = normalizePhone(phoneA);
  const b = normalizePhone(phoneB);
  if (!a || !b) return false;
  if (a === b) return true;
  // Also allow matching last 10 digits if one has country code and the other doesn't
  if (a.length >= 10 && b.length >= 10 && a.slice(-10) === b.slice(-10)) {
    return true;
  }
  return false;
}

function rememberLid(lid, phone) {
  if (!lid || !phone || lidToPhone.get(lid) === phone) return;
  lidToPhone.set(lid, phone);
  saveState();
}

/**
 * Works out who a chat JID really is. WhatsApp hides many numbers behind @lid IDs,
 * so `id` is the real phone when known and the LID otherwise.
 * @param {string} jid - remoteJid or participant
 * @param {string} [phoneJid] - key.senderPn / key.participantPn when WhatsApp sent one
 * @returns {{ id: string, phone: string, lid: string }}
 */
function resolveContact(jid, phoneJid) {
  const digits = normalizePhone(jid);
  if (String(jid).endsWith('@lid')) {
    const sentPhone = normalizePhone(phoneJid);
    if (sentPhone) rememberLid(digits, sentPhone);
    const phone = sentPhone || lidToPhone.get(digits) || '';
    return { id: phone || digits, phone, lid: digits };
  }
  let lid = '';
  for (const [knownLid, knownPhone] of lidToPhone) {
    if (knownPhone === digits) lid = knownLid;
  }
  return { id: digits, phone: digits, lid };
}

// Learns LID-to-phone pairs from the contact list WhatsApp syncs to linked devices
function learnContacts(contacts) {
  for (const contact of contacts || []) {
    const ids = [contact.id, contact.lid, contact.jid].filter(Boolean);
    const lidJid = ids.find((id) => id.endsWith('@lid'));
    const phoneJid = ids.find((id) => id.endsWith('@s.whatsapp.net'));
    if (lidJid && phoneJid) rememberLid(normalizePhone(lidJid), normalizePhone(phoneJid));
  }
}

// A LID is not a phone number, so it only ever matches exactly
function contactListHas(list, phone, lid) {
  return list.find((item) => {
    const entry = normalizePhone(item.phone);
    if (lid && entry === lid) return true;
    return phone !== lid && phonesMatch(entry, phone);
  });
}

function recordManualActivity(chatKeys) {
  const now = Date.now();
  for (const key of chatKeys.filter(Boolean)) manualPauseMap.set(key, now);
  saveState();
}

function getManualPauseRemainingMs(chatKeys, config = loadConfig(), nowMs = Date.now()) {
  const pauseMs = Number(config.manualPauseMinutes ?? 0) * 60 * 1000;
  if (pauseMs <= 0) return 0;
  const lastActive = Math.max(0, ...chatKeys.filter(Boolean).map((key) => manualPauseMap.get(key) || 0));
  return Math.max(0, pauseMs - (nowMs - lastActive));
}

function reserveReply(contactId) {
  pendingReplies.add(contactId);
}

function releaseReply(contactId) {
  pendingReplies.delete(contactId);
}

// Cooldowns only start once a reply was really delivered
function commitReply(contactId, cooldownKey) {
  const now = Date.now();
  pendingReplies.delete(contactId);
  cooldownMap.set(`${contactId}:any`, now);
  if (cooldownKey) cooldownMap.set(cooldownKey, now);
  saveState();
}

function isWithinSchedule(startTime, endTime, now = new Date()) {
  const [startH, startM] = (startTime || '22:00').split(':').map(Number);
  const [endH, endM] = (endTime || '08:00').split(':').map(Number);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  } else {
    // Overnight schedule (e.g. 22:00 to 08:00)
    return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
  }
}

function getGreeting(now = new Date()) {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 22) return 'Good evening';
  return 'Good evening';
}

function resolveSpintax(text) {
  if (!text) return '';
  let prev;
  let current = String(text);
  const regex = /\{([^{}]+)\}/g;
  do {
    prev = current;
    current = current.replace(regex, (match, choices) => {
      if (!choices.includes('|')) return match;
      const parts = choices.split('|');
      const pick = parts[Math.floor(Math.random() * parts.length)];
      return pick.trim();
    });
  } while (current !== prev);
  return current;
}

function formatReplyTemplate(template, context = {}) {
  const now = new Date();
  const name = context.senderName || context.phone || 'there';
  const firstName = name.split(' ')[0] || name;
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const dayStr = now.toLocaleDateString([], { weekday: 'long' });
  const monthStr = now.toLocaleDateString([], { month: 'long' });
  const greeting = getGreeting(now);
  const randomCode = Math.random().toString(36).substring(2, 7).toUpperCase();

  let resolved = resolveSpintax(template);

  return resolved
    .replace(/\{name\}/gi, name)
    .replace(/\{first_name\}/gi, firstName)
    .replace(/\{phone\}/gi, context.phone || '')
    .replace(/\{time\}/gi, timeStr)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{day\}/gi, dayStr)
    .replace(/\{month\}/gi, monthStr)
    .replace(/\{greeting\}/gi, greeting)
    .replace(/\{salutation\}/gi, greeting)
    .replace(/\{random_code\}/gi, randomCode)
    .replace(/\{incoming_text\}/gi, context.incomingText || '');
}

const MATCH_TYPES = ['contains', 'exact', 'starts_with', 'ends_with', 'contains_all', 'regex'];

function doesRuleMatch(rule, incomingText) {
  if (!rule.enabled || !Array.isArray(rule.keywords) || rule.keywords.length === 0) {
    return false;
  }
  const text = String(incomingText || '').trim();
  const lowerText = text.toLowerCase();
  const matchType = rule.matchType || 'contains';

  if (matchType === 'contains_all') {
    const allPresent = rule.keywords.every((rawKw) => {
      const kw = String(rawKw || '').trim().toLowerCase();
      return kw ? lowerText.includes(kw) : true;
    });
    if (allPresent && rule.keywords.length > 0) {
      return { matchedKeyword: rule.keywords.join(' + ') };
    }
    return false;
  }

  for (const rawKw of rule.keywords) {
    const kw = String(rawKw || '').trim();
    if (!kw) continue;
    const lowerKw = kw.toLowerCase();

    switch (matchType) {
      case 'exact':
        if (lowerText === lowerKw) return { matchedKeyword: kw };
        break;
      case 'starts_with':
        if (lowerText.startsWith(lowerKw)) return { matchedKeyword: kw };
        break;
      case 'ends_with':
        if (lowerText.endsWith(lowerKw)) return { matchedKeyword: kw };
        break;
      case 'regex':
        try {
          const regex = new RegExp(kw, 'i');
          if (regex.test(text)) return { matchedKeyword: kw };
        } catch {
          // Ignore invalid regex
        }
        break;
      case 'contains':
      default:
        if (lowerText.includes(lowerKw)) return { matchedKeyword: kw };
        break;
    }
  }
  return false;
}

const RULE_TEMPLATES = [
  {
    name: 'Smart Interactive Menu',
    keywords: ['menu', 'help', 'options', 'info'],
    matchType: 'contains',
    cooldownMinutes: 5,
    delaySeconds: 2,
    replyText: '{greeting} {name}! 👋 Welcome to our WhatsApp assistant. Please reply with a number to continue:\n\n1️⃣ Services & Packages\n2️⃣ Portfolio & Recent Work\n3️⃣ Pricing & Quotations\n4️⃣ Talk to me directly\n\nHow can I help you today?'
  },
  {
    name: 'Menu Option 1 - Services',
    keywords: ['1', 'services', 'packages'],
    matchType: 'exact',
    cooldownMinutes: 5,
    delaySeconds: 1,
    replyText: '✨ *Our Core Services*:\n• Web & Mobile App Development\n• UI/UX Design & Branding\n• Automation & Custom Bots\n\nReply *3* for pricing, or reply *menu* to go back!'
  },
  {
    name: 'Menu Option 3 - Pricing',
    keywords: ['3', 'pricing', 'price', 'rates', 'quote'],
    matchType: 'contains',
    cooldownMinutes: 5,
    delaySeconds: 1,
    replyText: '💰 *Pricing Overview*:\n• Small Projects: starting from $299\n• Custom Full-Stack Apps: starting from $999\n• Monthly Maintenance: $150/mo\n\nWould you like a custom quote for your project, {first_name}?'
  },
  {
    name: 'Professional Business Greeting',
    keywords: ['hi', 'hello', 'hey', 'good morning', 'good afternoon'],
    matchType: 'exact',
    cooldownMinutes: 15,
    delaySeconds: 2,
    replyText: '{greeting} {first_name}! 👋 Thank you for reaching out. {How can I assist you today?|Great to hear from you. What can I help you with?}'
  },
  {
    name: 'Busy in Meeting / Call',
    keywords: ['are you free', 'call me', 'urgent call'],
    matchType: 'contains',
    cooldownMinutes: 10,
    delaySeconds: 2,
    replyText: 'Hi {name}, I am currently on a client call. If urgent, please give me a direct phone call—otherwise I will message you back within the hour!'
  },
  {
    name: 'Office Location & Hours',
    keywords: ['location', 'address', 'where are you', 'office'],
    matchType: 'contains',
    cooldownMinutes: 30,
    delaySeconds: 1,
    replyText: '📍 *Office Location*:\nTower 4, Horizon Business Hub, City Center.\n🕒 Working Hours: Mon–Fri, 9:00 AM – 6:30 PM.\n\nLooking forward to meeting you!'
  }
];

/**
 * Evaluates an incoming WhatsApp message against config rules, contact filters, and away settings.
 * @param {Object} params
 * @param {string} params.phone - Sender phone number or JID (the resolved contact id for live messages)
 * @param {string} [params.lid] - Sender's hidden WhatsApp LID, when known
 * @param {string[]} [params.chatKeys] - Keys for the manual pause check; defaults to the contact
 * @param {string} params.senderName - Sender pushName
 * @param {string} params.text - Incoming message text
 * @param {boolean} params.isGroup - Whether message is from a group
 * @param {boolean} params.ignoreCooldown - Used by simulator when testing repeatedly
 *
 * Never starts a cooldown itself: callers use reserveReply() and commitReply() around the real send.
 */
function evaluateIncomingMessage({ phone, lid = '', chatKeys, senderName, text, isGroup = false, ignoreCooldown = false }) {
  const config = loadConfig();
  const cleanPhone = normalizePhone(phone);

  if (config.dmOnly && isGroup) {
    return {
      shouldReply: false,
      reason: 'Ignored group chat message (Direct Messages only mode is ON)'
    };
  }

  const trimmedText = String(text || '').trim();
  if (!trimmedText) {
    return {
      shouldReply: false,
      reason: 'Ignored empty/non-text message'
    };
  }

  // Contact filter check (Whitelist / Blacklist)
  const filterMode = config.contactFilter?.mode || 'blacklist';
  const whitelist = config.contactFilter?.whitelist || [];
  const blacklist = config.contactFilter?.blacklist || [];

  if (filterMode === 'blacklist') {
    const blocked = contactListHas(blacklist, cleanPhone, lid);
    if (blocked) {
      return {
        shouldReply: false,
        reason: `Contact ${cleanPhone} (${blocked.label || 'Blacklisted'}) is on the Blacklist`
      };
    }
  } else if (filterMode === 'whitelist') {
    const allowed = contactListHas(whitelist, cleanPhone, lid);
    if (!allowed) {
      return {
        shouldReply: false,
        reason: `Contact ${cleanPhone} is not in the Whitelist`
      };
    }
  }

  const nowMs = Date.now();

  if (!ignoreCooldown) {
    const pauseLeftMs = getManualPauseRemainingMs(chatKeys || [cleanPhone, lid], config, nowMs);
    if (pauseLeftMs > 0) {
      return {
        shouldReply: false,
        reason: `You're chatting here yourself, so auto-reply is paused (${Math.ceil(pauseLeftMs / 60000)}m left)`
      };
    }
  }

  // The contact passed every filter and no keyword rule covers this message, so an AI draft may help.
  // Filters run first on purpose: a blacklisted contact never reaches the model.
  const draftEligible = !(config.rules || []).some((rule) => doesRuleMatch(rule, trimmedText));

  if (!config.masterEnabled) {
    return {
      shouldReply: false,
      draftEligible,
      reason: 'Master Auto-Reply is turned OFF'
    };
  }

  if (!ignoreCooldown) {
    if (pendingReplies.has(cleanPhone)) {
      return {
        shouldReply: false,
        draftEligible,
        reason: 'A reply to this contact is already on its way'
      };
    }

    const gapMs = Number(config.contactCooldownSeconds ?? 0) * 1000;
    const lastAnyReply = cooldownMap.get(`${cleanPhone}:any`) || 0;
    if (gapMs > 0 && nowMs - lastAnyReply < gapMs) {
      return {
        shouldReply: false,
        draftEligible,
        reason: `Replied to this contact moments ago (${Math.ceil((gapMs - (nowMs - lastAnyReply)) / 1000)}s until the next reply is allowed)`
      };
    }
  }

  // 1. Check Keyword Rules in order
  for (const rule of config.rules || []) {
    const match = doesRuleMatch(rule, trimmedText);
    if (match) {
      const cooldownKey = `${cleanPhone}:rule:${rule.id}`;
      const cooldownMins = Number(rule.cooldownMinutes ?? 0);
      const lastSent = cooldownMap.get(cooldownKey) || 0;

      if (!ignoreCooldown && cooldownMins > 0 && nowMs - lastSent < cooldownMins * 60 * 1000) {
        const remainingMins = Math.ceil((cooldownMins * 60 * 1000 - (nowMs - lastSent)) / 60000);
        // The canned reply already went out recently, so this repeat is one for the AI to answer
        return {
          shouldReply: false,
          draftEligible: true,
          reason: `Matched rule "${rule.name}" ("${match.matchedKeyword}"), but cooldown is active (${remainingMins}m left)`
        };
      }

      const replyText = formatReplyTemplate(rule.replyText, {
        phone: cleanPhone,
        senderName,
        incomingText: trimmedText
      });

      return {
        shouldReply: true,
        source: `Rule: ${rule.name}`,
        matchedKeyword: match.matchedKeyword,
        replyText,
        cooldownKey: cooldownMins > 0 ? cooldownKey : null,
        delaySeconds: Number(rule.delaySeconds ?? config.defaultDelaySeconds ?? 2)
      };
    }
  }

  // 2. Check Away Message if no keyword rule matched
  const away = config.awayMode || {};
  if (away.enabled) {
    if (away.scheduleEnabled && !isWithinSchedule(away.startTime, away.endTime)) {
      return {
        shouldReply: false,
        draftEligible,
        reason: `No keyword matched, and Away Mode is outside scheduled hours (${away.startTime} - ${away.endTime})`
      };
    }

    const cooldownKey = `${cleanPhone}:away`;
    const cooldownMins = Number(away.cooldownMinutes ?? 30);
    const lastSent = cooldownMap.get(cooldownKey) || 0;

    if (!ignoreCooldown && cooldownMins > 0 && nowMs - lastSent < cooldownMins * 60 * 1000) {
      const remainingMins = Math.ceil((cooldownMins * 60 * 1000 - (nowMs - lastSent)) / 60000);
      return {
        shouldReply: false,
        draftEligible,
        reason: `Away Mode active, but already sent away message to ${cleanPhone} recently (${remainingMins}m cooldown left)`
      };
    }

    const replyText = formatReplyTemplate(away.message, {
      phone: cleanPhone,
      senderName,
      incomingText: trimmedText
    });

    return {
      shouldReply: true,
      draftEligible,
      source: 'Away Message',
      matchedKeyword: null,
      replyText,
      cooldownKey: cooldownMins > 0 ? cooldownKey : null,
      delaySeconds: Number(config.defaultDelaySeconds ?? 2)
    };
  }

  return {
    shouldReply: false,
    draftEligible,
    reason: 'No keyword rules matched and Away Mode is disabled'
  };
}

function resetCooldowns() {
  cooldownMap.clear();
  manualPauseMap.clear();
  saveState();
}

module.exports = {
  loadConfig,
  saveConfig,
  applyConfigPatch,
  loadLogs,
  addLogEntry,
  clearLogs,
  evaluateIncomingMessage,
  resetCooldowns,
  normalizePhone,
  resolveContact,
  learnContacts,
  recordManualActivity,
  getManualPauseRemainingMs,
  reserveReply,
  releaseReply,
  commitReply,
  formatReplyTemplate,
  getGreeting,
  resolveSpintax,
  RULE_TEMPLATES
};
