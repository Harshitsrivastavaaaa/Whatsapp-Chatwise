const MAX_PAGES = 300;

const PHONE_PATTERN = /(?<![\d.])(?:\+|00)?\d[\d\s().-]{7,18}\d(?!\d)/g;
const DATE_PATTERN = /^\d{1,4}[-./\s]\d{1,2}[-./\s]\d{1,4}$/;
const LABEL_PATTERN = /\b(name|full name|phone|phone no|phone number|mobile|mobile no|mobile number|mob|tel|telephone|contact|contact no|whatsapp|number|cell)\b\s*(?:no\.?)?\s*[:.\-#]*/gi;
const EMAIL_PATTERN = /\S+@\S+\.\S+/g;

// Text in a PDF has no rows or columns, only positions. These gaps turn positions back into a table.
function groupIntoRows(items) {
  const rows = [];
  const sorted = items
    .filter((item) => item.str && item.str.trim())
    .map((item) => ({
      text: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: item.width || 0,
      height: item.height || Math.abs(item.transform[3]) || 10
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  for (const item of sorted) {
    const row = rows.find((r) => Math.abs(r.y - item.y) <= Math.max(2, item.height * 0.5));
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }

  return rows.map(({ items: rowItems }) => {
    const cells = [];
    let end = null;
    for (const item of rowItems.sort((a, b) => a.x - b.x)) {
      const gap = end === null ? Infinity : item.x - end;
      if (gap > item.height * 1.2) cells.push(item.text);
      else cells[cells.length - 1] += `${gap > 1 ? ' ' : ''}${item.text}`;
      end = item.x + item.width;
    }
    return cells.map((cell) => cell.trim()).filter(Boolean);
  });
}

function findPhones(cell) {
  const phones = [];
  for (const match of cell.matchAll(PHONE_PATTERN)) {
    const raw = match[0].trim();
    if (DATE_PATTERN.test(raw)) continue;
    const digits = raw.replace(/\D/g, '').replace(/^00/, '');
    if (digits.length < 10 || digits.length > 15) continue;
    phones.push({ raw, digits, international: /^(\+|00)/.test(raw) });
  }
  return phones;
}

function cleanName(text) {
  const cleaned = text
    .replace(EMAIL_PATTERN, ' ')
    .replace(LABEL_PATTERN, ' ')
    .replace(/[\d+()[\]{}:;,#|/\\_*"]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.'-]+|[\s.'-]+$/g, '');
  return /\p{L}{2}/u.test(cleaned) ? cleaned : '';
}

function findName(cells, phoneCellIndex, phones, previousRow) {
  let own = cells[phoneCellIndex];
  for (const phone of phones) own = own.replace(phone.raw, ' ');

  // A name usually comes before the number in a row, so check that side first
  const candidates = [own, ...cells.slice(0, phoneCellIndex).reverse(), ...cells.slice(phoneCellIndex + 1)];
  for (const candidate of candidates) {
    const name = cleanName(candidate);
    if (name) return name;
  }

  // Card layouts put "Name: Rahul" on the line above the number
  const labelled = previousRow?.join(' ').match(/\bname\b\s*[:.-]\s*(.+)/i);
  return labelled ? cleanName(labelled[1]) : '';
}

/**
 * Turns table rows into contacts. Each row is an array of cell strings.
 * @returns {{ phone: string, name: string, international: boolean }[]}
 */
function extractContacts(rows) {
  const contacts = new Map();
  rows.forEach((cells, rowIndex) => {
    cells.forEach((cell, cellIndex) => {
      const phones = findPhones(cell);
      if (!phones.length) return;
      const name = findName(cells, cellIndex, phones, rows[rowIndex - 1]);
      for (const phone of phones) {
        const existing = contacts.get(phone.digits);
        if (existing) {
          existing.name ||= name;
        } else {
          contacts.set(phone.digits, { phone: phone.digits, name, international: phone.international });
        }
      }
    });
  });
  return [...contacts.values()];
}

function friendlyPdfError(err) {
  if (err?.name === 'PasswordException') return 'This PDF is password-protected. Remove the password and try again.';
  if (err?.name === 'InvalidPDFException') return "This file isn't a valid PDF.";
  return `Could not read this PDF: ${err?.message || 'unknown error'}`;
}

// Opens a PDF and returns its rows of cells. Throws an Error with a user-readable message.
async function readPdfRows(buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    throw new Error(friendlyPdfError(err));
  }

  try {
    if (doc.numPages > MAX_PAGES) {
      throw new Error(`This PDF has ${doc.numPages} pages. The limit is ${MAX_PAGES}.`);
    }

    const rows = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const { items } = await page.getTextContent();
      rows.push(...groupIntoRows(items));
      page.cleanup();
    }

    if (!rows.length) {
      throw new Error("This PDF has no readable text. It's probably a scanned image, which can't be read yet.");
    }

    return { rows, pages: doc.numPages };
  } finally {
    await loadingTask.destroy();
  }
}

/** Reads phone numbers and names from a PDF that contains real text. */
async function readContactsFromPdf(buffer) {
  const { rows, pages } = await readPdfRows(buffer);
  const contacts = extractContacts(rows);
  return {
    contacts,
    pages,
    withoutName: contacts.filter((c) => !c.name).length,
    withoutCountryCode: contacts.filter((c) => !c.international && c.phone.length === 10).length
  };
}

/** Reads a PDF's text, one line per row, for the knowledge base. */
async function readTextFromPdf(buffer) {
  const { rows, pages } = await readPdfRows(buffer);
  return { text: rows.map((cells) => cells.join(' | ')).join('\n'), pages };
}

module.exports = { extractContacts, readContactsFromPdf, readTextFromPdf };
