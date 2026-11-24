const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('../../config');
const { writeJsonAtomic } = require('../../lib/jsonStore');

const KNOWLEDGE_PATH = path.join(DATA_DIR, 'knowledge.json');

const MAX_ITEMS = 300;
const MAX_TITLE_CHARS = 120;
const MAX_CONTENT_CHARS = 4000;
const IMPORT_CHUNK_CHARS = 700;
// About 400 tokens: enough to answer from, while small models stay quick and keep the facts straight
const PROMPT_BUDGET_CHARS = 1500;

const STOP_WORDS = new Set(
  ('the and for are but not you your yours with this that these those have has had from what when where which who how why ' +
    'can could would should will shall may might does did was were been being about into over please thanks thank hello ' +
    'tell know want need get give send any some much many more also just like there here they them our ours its ' +
    'hai hain hoon tha thi kya kab kaise kaisa kaisi kahan kaun aap tum mujhe mera meri tera teri bhai yaar aur lekin ' +
    'bata batao bolo sakta sakti sakte chahiye milega milegi').split(' ')
);

// Words people use for the same idea, in English and Hinglish
const SYNONYMS = [
  ['price', 'prices', 'pricing', 'cost', 'costs', 'rate', 'rates', 'charge', 'charges', 'fee', 'fees', 'daam', 'kimat', 'keemat', 'kitna', 'kitne', 'kitni'],
  ['delivery', 'deliver', 'shipping', 'ship', 'courier', 'dispatch'],
  ['hours', 'timing', 'timings', 'time', 'open', 'close', 'closed', 'khula', 'band'],
  ['discount', 'offer', 'offers', 'deal', 'deals', 'sale', 'coupon'],
  ['return', 'returns', 'refund', 'refunds', 'exchange', 'replace', 'replacement'],
  ['warranty', 'guarantee'],
  ['payment', 'pay', 'upi', 'cash', 'emi', 'card'],
  ['address', 'location', 'shop', 'store', 'kahan']
];

function loadItems() {
  try {
    return JSON.parse(fs.readFileSync(KNOWLEDGE_PATH, 'utf8'));
  } catch {
    return [];
  }
}

let items = loadItems();

function save() {
  writeJsonAtomic(KNOWLEDGE_PATH, items);
}

function listKnowledge() {
  return items;
}

function cleanEntry({ title, content }) {
  const cleanTitle = String(title ?? '').trim();
  const cleanContent = String(content ?? '').trim();
  if (!cleanTitle) throw new Error('Add a product or topic name');
  if (!cleanContent) throw new Error('Add the details the AI should use');
  if (cleanTitle.length > MAX_TITLE_CHARS) throw new Error(`The name can be at most ${MAX_TITLE_CHARS} characters`);
  if (cleanContent.length > MAX_CONTENT_CHARS) throw new Error(`The details can be at most ${MAX_CONTENT_CHARS} characters`);
  return { title: cleanTitle, content: cleanContent };
}

function newId() {
  return `kb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function addKnowledge(entry) {
  if (items.length >= MAX_ITEMS) throw new Error(`The knowledge base is full (${MAX_ITEMS} entries)`);
  const item = { id: newId(), ...cleanEntry(entry), updatedAt: new Date().toISOString() };
  items.unshift(item);
  save();
  return item;
}

function updateKnowledge(id, entry) {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error('This entry no longer exists');
  Object.assign(item, cleanEntry(entry), { updatedAt: new Date().toISOString() });
  save();
  return item;
}

function deleteKnowledge(id) {
  items = items.filter((item) => item.id !== id);
  save();
}

/** Splits a long document into entries, so a search can pick out just the relevant part. */
function splitIntoEntries(text, sourceName) {
  const baseName = String(sourceName || 'Imported document').replace(/\.[^.]+$/, '').slice(0, 80);
  const blocks = String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n|\n(?=[^\n]{1,60}:\s*\n)/)
    .flatMap((block) => (block.length > IMPORT_CHUNK_CHARS ? block.split('\n') : [block]))
    .map((block) => block.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';
  const startsWithHeading = (block) => block.includes('\n') && block.split('\n')[0].trim().length <= 60;

  for (const block of blocks) {
    // A section with its own heading is one product or topic, so it stays a separate entry
    if (current && (startsWithHeading(block) || current.length + block.length + 1 > IMPORT_CHUNK_CHARS)) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current}\n${block}` : block;
  }
  if (current) chunks.push(current);

  return chunks.map((chunk, index) => {
    if (startsWithHeading(chunk)) {
      const [heading, ...body] = chunk.split('\n');
      return { title: heading.trim(), content: body.join('\n').trim().slice(0, MAX_CONTENT_CHARS) };
    }
    return {
      title: chunks.length > 1 ? `${baseName} (part ${index + 1})` : baseName,
      content: chunk.slice(0, MAX_CONTENT_CHARS)
    };
  });
}

function importKnowledge(text, sourceName) {
  const entries = splitIntoEntries(text, sourceName);
  if (!entries.length) throw new Error('No readable text was found in this file');
  if (items.length + entries.length > MAX_ITEMS) {
    throw new Error(`This file would make ${items.length + entries.length} entries, and the limit is ${MAX_ITEMS}`);
  }
  const now = new Date().toISOString();
  const added = entries.map((entry) => ({ id: newId(), ...cleanEntry(entry), updatedAt: now }));
  items = [...added, ...items];
  save();
  return added;
}

function tokenize(text) {
  return (String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((word) => word.length >= 3 || /\d/.test(word));
}

function queryTerms(query) {
  const terms = new Set();
  for (const word of tokenize(query)) {
    const group = SYNONYMS.find((words) => words.includes(word));
    if (group) group.forEach((synonym) => terms.add(synonym));
    if (STOP_WORDS.has(word)) continue;
    terms.add(word);
    if (word.endsWith('s')) terms.add(word.slice(0, -1));
    else terms.add(`${word}s`);
  }
  return terms;
}

function scoreEntry(item, terms) {
  const titleWords = new Set(tokenize(item.title));
  let score = 0;
  for (const word of titleWords) if (terms.has(word)) score += 5;
  for (const word of tokenize(item.content)) if (terms.has(word)) score += 1;
  return score;
}

/**
 * Picks the entries that help answer a message, within what a small model can read.
 * A small knowledge base is sent whole, so the model can compare products.
 */
function searchKnowledge(query, budget = PROMPT_BUDGET_CHARS) {
  const size = items.reduce((sum, item) => sum + item.title.length + item.content.length + 4, 0);
  if (size <= budget) return items;

  const terms = queryTerms(query);
  const ranked = items
    .map((item) => ({ item, score: scoreEntry(item, terms) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);

  const picked = [];
  let used = 0;
  for (const { item } of ranked) {
    const room = budget - used - item.title.length - 4;
    if (room < 120) break;
    picked.push(item.content.length > room ? { ...item, content: `${item.content.slice(0, room)}…` } : item);
    used += item.title.length + Math.min(item.content.length, room) + 4;
  }
  return picked;
}

module.exports = {
  listKnowledge,
  addKnowledge,
  updateKnowledge,
  deleteKnowledge,
  importKnowledge,
  splitIntoEntries,
  searchKnowledge
};
