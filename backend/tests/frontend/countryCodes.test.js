const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  COMMON_COUNTRY_CODES,
  COUNTRY_CODES,
  needsCountryCode,
  countMissingCountryCodes,
  addCountryCode
} = require('../../../frontend/assets/js/shared/country-codes');
const { parseRecipientsList } = require('../../src/services/broadcast/bulkEngine');

test('numbers without a code are recognised', () => {
  for (const phone of ['9812345678', '98123 45678', '098123 45678', '09812345678', '81234567']) {
    assert.equal(needsCountryCode(phone), true, phone);
  }
});

test('numbers that already have a code are left alone', () => {
  for (const phone of ['+91 98123 45678', '919812345678', '447700900123', '0091 9812345678', '14155552671', '']) {
    assert.equal(needsCountryCode(phone), false, phone);
  }
});

test('the code is added only where needed, keeping names and extra columns', () => {
  const input = ['9812345678, Rahul, VIP', '919876543210, Priya', '+44 7700 900123, Sana', '09811122233\tKabir', '81234567;Meera'].join('\n');
  assert.equal(
    addCountryCode(input, '91'),
    ['+919812345678, Rahul, VIP', '919876543210, Priya', '+44 7700 900123, Sana', '+919811122233\tKabir', '+9181234567;Meera'].join('\n')
  );
});

test('a leading 0 is dropped rather than kept after the code', () => {
  assert.equal(addCountryCode('07700900123, Sana', '44'), '+447700900123, Sana');
});

test('spaces and dashes in a number are tidied when the code is added', () => {
  assert.equal(addCountryCode('98123-45678, Rahul', '91'), '+919812345678, Rahul');
});

test('adding a code twice changes nothing the second time', () => {
  const once = addCountryCode('9812345678, Rahul', '91');
  assert.equal(addCountryCode(once, '91'), once);
  assert.equal(countMissingCountryCodes(once), 0);
});

test('counts only the numbers that need a code', () => {
  assert.equal(countMissingCountryCodes('9812345678\n919876543210\n\n09811122233, Kabir\n+15551234567'), 2);
  assert.equal(countMissingCountryCodes(''), 0);
});

test('a header row is not treated as a contact', () => {
  const input = 'phone, name\n9812345678, Rahul';
  assert.equal(countMissingCountryCodes(input), 1);
  assert.equal(addCountryCode(input, '91'), 'phone, name\n+919812345678, Rahul');
});

test('the Broadcast parser accepts the result, with names intact', () => {
  const [contact] = parseRecipientsList(addCountryCode('09812345678, Rahul Sharma', '91'));
  assert.equal(contact.phone, '919812345678');
  assert.equal(contact.name, 'Rahul Sharma');
});

test('the country list is complete and well formed', () => {
  assert.ok(COUNTRY_CODES.length > 180);
  for (const [name, code] of [...COUNTRY_CODES, ...COMMON_COUNTRY_CODES]) {
    assert.ok(name.length > 1, name);
    assert.match(code, /^[1-9]\d{0,2}$/, name);
  }
  const names = COUNTRY_CODES.map(([name]) => name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual([...names].sort((a, b) => a.localeCompare(b)), names);
});
