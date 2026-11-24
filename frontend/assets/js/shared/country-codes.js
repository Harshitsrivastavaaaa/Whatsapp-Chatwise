// Country calling codes and the rules for adding one to a recipient list.
// Loaded by the Broadcast page, and by the tests in Node.
(function (root) {
  const COMMON_COUNTRY_CODES = [
    ['India', '91'],
    ['United States / Canada', '1'],
    ['United Kingdom', '44'],
    ['United Arab Emirates', '971'],
    ['Saudi Arabia', '966'],
    ['Australia', '61'],
    ['Singapore', '65'],
    ['Pakistan', '92'],
    ['Bangladesh', '880'],
    ['Nepal', '977']
  ];

  const COUNTRY_CODES = [
    ['Afghanistan', '93'], ['Albania', '355'], ['Algeria', '213'], ['Andorra', '376'], ['Angola', '244'],
    ['Argentina', '54'], ['Armenia', '374'], ['Australia', '61'], ['Austria', '43'], ['Azerbaijan', '994'],
    ['Bahrain', '973'], ['Bangladesh', '880'], ['Belarus', '375'], ['Belgium', '32'], ['Belize', '501'],
    ['Benin', '229'], ['Bhutan', '975'], ['Bolivia', '591'], ['Bosnia and Herzegovina', '387'], ['Botswana', '267'],
    ['Brazil', '55'], ['Brunei', '673'], ['Bulgaria', '359'], ['Burkina Faso', '226'], ['Burundi', '257'],
    ['Cambodia', '855'], ['Cameroon', '237'], ['Canada', '1'], ['Cape Verde', '238'], ['Central African Republic', '236'],
    ['Chad', '235'], ['Chile', '56'], ['China', '86'], ['Colombia', '57'], ['Comoros', '269'],
    ['Congo', '242'], ['Congo (DR)', '243'], ['Costa Rica', '506'], ['Croatia', '385'], ['Cuba', '53'],
    ['Cyprus', '357'], ['Czechia', '420'], ['Denmark', '45'], ['Djibouti', '253'], ['Ecuador', '593'],
    ['Egypt', '20'], ['El Salvador', '503'], ['Equatorial Guinea', '240'], ['Eritrea', '291'], ['Estonia', '372'],
    ['Eswatini', '268'], ['Ethiopia', '251'], ['Fiji', '679'], ['Finland', '358'], ['France', '33'],
    ['Gabon', '241'], ['Gambia', '220'], ['Georgia', '995'], ['Germany', '49'], ['Ghana', '233'],
    ['Greece', '30'], ['Guatemala', '502'], ['Guinea', '224'], ['Guyana', '592'], ['Haiti', '509'],
    ['Honduras', '504'], ['Hong Kong', '852'], ['Hungary', '36'], ['Iceland', '354'], ['India', '91'],
    ['Indonesia', '62'], ['Iran', '98'], ['Iraq', '964'], ['Ireland', '353'], ['Israel', '972'],
    ['Italy', '39'], ['Ivory Coast', '225'], ['Japan', '81'], ['Jordan', '962'], ['Kazakhstan', '7'],
    ['Kenya', '254'], ['Kuwait', '965'], ['Kyrgyzstan', '996'], ['Laos', '856'], ['Latvia', '371'],
    ['Lebanon', '961'], ['Lesotho', '266'], ['Liberia', '231'], ['Libya', '218'], ['Liechtenstein', '423'],
    ['Lithuania', '370'], ['Luxembourg', '352'], ['Macau', '853'], ['Madagascar', '261'], ['Malawi', '265'],
    ['Malaysia', '60'], ['Maldives', '960'], ['Mali', '223'], ['Malta', '356'], ['Mauritania', '222'],
    ['Mauritius', '230'], ['Mexico', '52'], ['Moldova', '373'], ['Monaco', '377'], ['Mongolia', '976'],
    ['Montenegro', '382'], ['Morocco', '212'], ['Mozambique', '258'], ['Myanmar', '95'], ['Namibia', '264'],
    ['Nepal', '977'], ['Netherlands', '31'], ['New Zealand', '64'], ['Nicaragua', '505'], ['Niger', '227'],
    ['Nigeria', '234'], ['North Macedonia', '389'], ['Norway', '47'], ['Oman', '968'], ['Pakistan', '92'],
    ['Palestine', '970'], ['Panama', '507'], ['Papua New Guinea', '675'], ['Paraguay', '595'], ['Peru', '51'],
    ['Philippines', '63'], ['Poland', '48'], ['Portugal', '351'], ['Qatar', '974'], ['Romania', '40'],
    ['Russia', '7'], ['Rwanda', '250'], ['Saudi Arabia', '966'], ['Senegal', '221'], ['Serbia', '381'],
    ['Seychelles', '248'], ['Sierra Leone', '232'], ['Singapore', '65'], ['Slovakia', '421'], ['Slovenia', '386'],
    ['Somalia', '252'], ['South Africa', '27'], ['South Korea', '82'], ['South Sudan', '211'], ['Spain', '34'],
    ['Sri Lanka', '94'], ['Sudan', '249'], ['Suriname', '597'], ['Sweden', '46'], ['Switzerland', '41'],
    ['Syria', '963'], ['Taiwan', '886'], ['Tajikistan', '992'], ['Tanzania', '255'], ['Thailand', '66'],
    ['Togo', '228'], ['Trinidad and Tobago', '1'], ['Tunisia', '216'], ['Turkey', '90'], ['Turkmenistan', '993'],
    ['Uganda', '256'], ['Ukraine', '380'], ['United Arab Emirates', '971'], ['United Kingdom', '44'], ['United States', '1'],
    ['Uruguay', '598'], ['Uzbekistan', '998'], ['Venezuela', '58'], ['Vietnam', '84'], ['Yemen', '967'],
    ['Zambia', '260'], ['Zimbabwe', '263'],
    ['Antigua and Barbuda', '1'], ['Bahamas', '1'], ['Barbados', '1'], ['Bermuda', '1'], ['Dominica', '1'],
    ['Dominican Republic', '1'], ['Faroe Islands', '298'], ['Gibraltar', '350'], ['Greenland', '299'], ['Grenada', '1'],
    ['Guinea-Bissau', '245'], ['Jamaica', '1'], ['Kiribati', '686'], ['Kosovo', '383'], ['Marshall Islands', '692'],
    ['Micronesia', '691'], ['Nauru', '674'], ['North Korea', '850'], ['Palau', '680'], ['Puerto Rico', '1'],
    ['Saint Kitts and Nevis', '1'], ['Saint Lucia', '1'], ['Saint Vincent and the Grenadines', '1'], ['Samoa', '685'], ['San Marino', '378'],
    ['Sao Tome and Principe', '239'], ['Solomon Islands', '677'], ['Timor-Leste', '670'], ['Tonga', '676'], ['Tuvalu', '688'],
    ['Vanuatu', '678'], ['Vatican City', '379']
  ].sort(([a], [b]) => a.localeCompare(b));

  const HEADER_ROW = /^(phone|number|mobile)/i;

  // Same column rules as parseRecipientsList() in bulkEngine.js
  function splitRecipientLine(line) {
    const delimiter = ['\t', ',', ';'].find((d) => line.includes(d));
    if (!delimiter) return { phone: line, rest: '' };
    const at = line.indexOf(delimiter);
    return { phone: line.slice(0, at), rest: line.slice(at) };
  }

  // A number starting with + or 00 already has one. Otherwise, national numbers are at most
  // 10 digits, or 11 with the leading 0 used for calls inside a country (like 09812345678).
  function needsCountryCode(rawPhone) {
    const phone = String(rawPhone || '').trim();
    if (/^(\+|00)/.test(phone)) return false;
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 7 && (digits.length <= 10 || (digits.length === 11 && digits.startsWith('0')));
  }

  function eachRecipient(text, visit) {
    return String(text || '')
      .split(/\r?\n/)
      .map((line, index) => {
        if (!line.trim() || (index === 0 && HEADER_ROW.test(line.trim()))) return line;
        return visit(line);
      })
      .join('\n');
  }

  function countMissingCountryCodes(text) {
    let count = 0;
    eachRecipient(text, (line) => {
      if (needsCountryCode(splitRecipientLine(line).phone)) count += 1;
      return line;
    });
    return count;
  }

  /** Adds the code to every number that lacks one, leaving names and all other numbers alone. */
  function addCountryCode(text, code) {
    return eachRecipient(text, (line) => {
      const { phone, rest } = splitRecipientLine(line);
      if (!needsCountryCode(phone)) return line;
      return `+${code}${phone.replace(/\D/g, '').replace(/^0+/, '')}${rest}`;
    });
  }

  const api = {
    COMMON_COUNTRY_CODES,
    COUNTRY_CODES,
    needsCountryCode,
    countMissingCountryCodes,
    addCountryCode
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CountryCodes = api;
})(typeof window !== 'undefined' ? window : globalThis);
