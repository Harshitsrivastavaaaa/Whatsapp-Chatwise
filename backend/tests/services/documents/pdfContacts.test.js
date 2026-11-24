const { test } = require('node:test');
const assert = require('node:assert/strict');

const { extractContacts, readContactsFromPdf } = require('../../../src/services/documents/pdfContacts');

// Builds a small real PDF. Each entry is [x, y, text].
function makePdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;

  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds = pages.map((entries) => {
    const content = entries
      .map(([x, y, text]) => `BT /F1 11 Tf ${x} ${y} Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`)
      .join('\n');
    const stream = add(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${stream} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
  });
  objects[1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

test('reads a table, keeping each name with its number', async () => {
  const pdf = makePdf([[
    [50, 720, 'No'], [90, 720, 'Name'], [260, 720, 'Mobile'], [400, 720, 'City'],
    [50, 700, '1'], [90, 700, 'Rahul Sharma'], [260, 700, '+91 98123 45678'], [400, 700, 'Delhi'],
    [50, 680, '2'], [90, 680, 'Priya Nair'], [260, 680, '+91 98765 43210'], [400, 680, 'Kochi']
  ]]);
  const result = await readContactsFromPdf(pdf);
  assert.deepEqual(result.contacts, [
    { phone: '919812345678', name: 'Rahul Sharma', international: true },
    { phone: '919876543210', name: 'Priya Nair', international: true }
  ]);
  assert.equal(result.pages, 1);
  assert.equal(result.withoutCountryCode, 0);
});

test('reads every page and removes duplicates', async () => {
  const pdf = makePdf([
    [[50, 700, 'Aarav'], [250, 700, '+919811111111']],
    [[50, 700, 'Aarav again'], [250, 700, '+919811111111'], [50, 680, 'Isha'], [250, 680, '+919822222222']]
  ]);
  const result = await readContactsFromPdf(pdf);
  assert.equal(result.pages, 2);
  assert.deepEqual(result.contacts.map((c) => c.name), ['Aarav', 'Isha']);
});

test('flags numbers that have no country code', async () => {
  const result = await readContactsFromPdf(makePdf([[[50, 700, 'Meera'], [250, 700, '9812345678']]]));
  assert.equal(result.contacts[0].phone, '9812345678');
  assert.equal(result.withoutCountryCode, 1);
});

test('reads a labelled card layout, with the name on the line above', async () => {
  const pdf = makePdf([[[50, 700, 'Name: Kabir Rao'], [50, 684, 'Phone: +44 7700 900123']]]);
  const { contacts } = await readContactsFromPdf(pdf);
  assert.deepEqual(contacts, [{ phone: '447700900123', name: 'Kabir Rao', international: true }]);
});

test('a number with no name is kept and counted', async () => {
  const result = await readContactsFromPdf(makePdf([[[50, 700, '+91 98123 45678']]]));
  assert.equal(result.contacts[0].name, '');
  assert.equal(result.withoutName, 1);
});

test('a PDF with no text gets a clear message', async () => {
  await assert.rejects(readContactsFromPdf(makePdf([[]])), /no readable text/);
});

test('a file that is not a PDF gets a clear message', async () => {
  await assert.rejects(readContactsFromPdf(Buffer.from('this is not a pdf at all')), /valid PDF|Could not read/);
});

test('dates, short numbers and long IDs are not treated as phone numbers', () => {
  const contacts = extractContacts([
    ['Invoice date', '12-05-2026'],
    ['Pin code', '110001'],
    ['Order ID', '12345678901234567890'],
    ['Total', '1,250.00'],
    ['Real Person', '+919812345678']
  ]);
  assert.deepEqual(contacts.map((c) => c.phone), ['919812345678']);
});

test('the name comes from the best cell, without labels or email addresses', () => {
  const [first, second, third] = extractContacts([
    ['7', 'Rohan Das', 'rohan@example.com', 'Mobile: +919811111111'],
    ['+919822222222', 'Sana Khan'],
    ['Name: Neha, Phone: +919833333333']
  ]);
  assert.equal(first.name, 'Rohan Das');
  assert.equal(second.name, 'Sana Khan');
  assert.equal(third.name, 'Neha');
});

test('common number formats are understood', () => {
  const contacts = extractContacts([
    ['A One', '0091 98111 22222'],
    ['B Two', '(+1) 415-555-2671'],
    ['C Three', '+44 (0)20 7946 0958']
  ]);
  assert.deepEqual(contacts.map((c) => c.phone), ['919811122222', '14155552671', '4402079460958']);
});
