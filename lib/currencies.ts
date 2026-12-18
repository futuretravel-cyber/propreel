// World currency list and formatting helpers for the South African site.
// The chosen ISO 4217 code is stored on drafts/listings and sent to the AI
// prompts so every price uses the same currency from form to final output.

const CURRENCY_PAIRS: Array<[string, string]> = [
  ['USD', 'US Dollar'], ['EUR', 'Euro'], ['GBP', 'British Pound'], ['ZAR', 'South African Rand'],
  ['AED', 'UAE Dirham'], ['AUD', 'Australian Dollar'], ['CAD', 'Canadian Dollar'], ['NZD', 'New Zealand Dollar'],
  ['CHF', 'Swiss Franc'], ['CNY', 'Chinese Yuan'], ['JPY', 'Japanese Yen'], ['HKD', 'Hong Kong Dollar'],
  ['SGD', 'Singapore Dollar'], ['INR', 'Indian Rupee'], ['IDR', 'Indonesian Rupiah'], ['MYR', 'Malaysian Ringgit'],
  ['PHP', 'Philippine Peso'], ['THB', 'Thai Baht'], ['VND', 'Vietnamese Dong'], ['KRW', 'South Korean Won'],
  ['TWD', 'New Taiwan Dollar'], ['PKR', 'Pakistani Rupee'], ['BDT', 'Bangladeshi Taka'], ['LKR', 'Sri Lankan Rupee'],
  ['NPR', 'Nepalese Rupee'], ['KWD', 'Kuwaiti Dinar'], ['QAR', 'Qatari Riyal'], ['SAR', 'Saudi Riyal'],
  ['OMR', 'Omani Rial'], ['BHD', 'Bahraini Dinar'], ['ILS', 'Israeli New Shekel'], ['TRY', 'Turkish Lira'],
  ['EGP', 'Egyptian Pound'], ['NGN', 'Nigerian Naira'], ['KES', 'Kenyan Shilling'], ['TZS', 'Tanzanian Shilling'],
  ['UGX', 'Ugandan Shilling'], ['GHS', 'Ghanaian Cedi'], ['MAD', 'Moroccan Dirham'], ['TND', 'Tunisian Dinar'],
  ['DZD', 'Algerian Dinar'], ['RON', 'Romanian Leu'], ['BGN', 'Bulgarian Lev'], ['PLN', 'Polish Zloty'],
  ['CZK', 'Czech Koruna'], ['HUF', 'Hungarian Forint'], ['SEK', 'Swedish Krona'], ['NOK', 'Norwegian Krone'],
  ['DKK', 'Danish Krone'], ['ISK', 'Icelandic Krona'], ['RUB', 'Russian Ruble'], ['UAH', 'Ukrainian Hryvnia'],
  ['KZT', 'Kazakhstani Tenge'], ['AZN', 'Azerbaijani Manat'], ['GEL', 'Georgian Lari'], ['BRL', 'Brazilian Real'],
  ['MXN', 'Mexican Peso'], ['ARS', 'Argentine Peso'], ['CLP', 'Chilean Peso'], ['COP', 'Colombian Peso'],
  ['PEN', 'Peruvian Sol'], ['UYU', 'Uruguayan Peso'], ['PYG', 'Paraguayan Guarani'], ['BOB', 'Bolivian Boliviano'],
  ['VES', 'Venezuelan Bolivar'], ['CRC', 'Costa Rican Colon'], ['DOP', 'Dominican Peso'], ['GTQ', 'Guatemalan Quetzal'],
  ['HNL', 'Honduran Lempira'], ['NIO', 'Nicaraguan Cordoba'], ['PAB', 'Panamanian Balboa'], ['JMD', 'Jamaican Dollar'],
  ['TTD', 'Trinidad and Tobago Dollar'], ['BBD', 'Barbadian Dollar'], ['BSD', 'Bahamian Dollar'], ['BZD', 'Belize Dollar'],
  ['CUP', 'Cuban Peso'], ['HTG', 'Haitian Gourde'], ['CVE', 'Cape Verdean Escudo'], ['XOF', 'West African CFA Franc'],
  ['XAF', 'Central African CFA Franc'], ['MUR', 'Mauritian Rupee'], ['MVR', 'Maldivian Rufiyaa'], ['SCR', 'Seychellois Rupee'],
  ['MZN', 'Mozambican Metical'], ['ZMW', 'Zambian Kwacha'], ['BWP', 'Botswana Pula'], ['NAD', 'Namibian Dollar'],
  ['SZL', 'Swazi Lilangeni'], ['LSL', 'Lesotho Loti'], ['MWK', 'Malawian Kwacha'], ['AOA', 'Angolan Kwanza'],
  ['RWF', 'Rwandan Franc'], ['ETB', 'Ethiopian Birr'], ['SOS', 'Somali Shilling'], ['SDG', 'Sudanese Pound'],
  ['LYD', 'Libyan Dinar'], ['IQD', 'Iraqi Dinar'], ['IRR', 'Iranian Rial'], ['JOD', 'Jordanian Dinar'],
  ['LBP', 'Lebanese Pound'], ['SYP', 'Syrian Pound'], ['AFN', 'Afghan Afghani'], ['MMK', 'Myanmar Kyat'],
  ['KHR', 'Cambodian Riel'], ['LAK', 'Lao Kip'], ['MNT', 'Mongolian Tugrik'], ['BND', 'Brunei Dollar'],
  ['FJD', 'Fijian Dollar'], ['PGK', 'Papua New Guinean Kina'], ['WST', 'Samoan Tala'], ['TOP', 'Tongan Paanga'],
  ['VUV', 'Vanuatu Vatu'], ['SBD', 'Solomon Islands Dollar'], ['XPF', 'CFP Franc'], ['MOP', 'Macanese Pataca'],
  ['KGS', 'Kyrgyzstani Som'], ['UZS', 'Uzbekistani Som'], ['TJS', 'Tajikistani Somoni'], ['TMT', 'Turkmenistani Manat'],
  ['MKD', 'Macedonian Denar'], ['ALL', 'Albanian Lek'], ['BAM', 'Bosnia-Herzegovina Mark'], ['MDL', 'Moldovan Leu'],
  ['RSD', 'Serbian Dinar'], ['BYN', 'Belarusian Ruble'], ['AMD', 'Armenian Dram'], ['CDF', 'Congolese Franc'],
  ['GMD', 'Gambian Dalasi'], ['GNF', 'Guinean Franc'], ['LRD', 'Liberian Dollar'], ['SLE', 'Sierra Leonean Leone'],
  ['SSP', 'South Sudanese Pound'], ['ERN', 'Eritrean Nakfa'], ['DJF', 'Djiboutian Franc'], ['KMF', 'Comorian Franc'],
  ['BIF', 'Burundian Franc'], ['MGA', 'Malagasy Ariary'], ['STN', 'Sao Tome Dobra'], ['XCD', 'East Caribbean Dollar'],
  ['AWG', 'Aruban Florin'], ['ANG', 'Netherlands Antillean Guilder'], ['SRD', 'Surinamese Dollar'], ['GYD', 'Guyanese Dollar'],
  ['KYD', 'Cayman Islands Dollar'], ['BMD', 'Bermudian Dollar'], ['GIP', 'Gibraltar Pound'], ['FKP', 'Falkland Islands Pound'],
  ['SHP', 'Saint Helena Pound'],
];

export const CURRENCIES = CURRENCY_PAIRS.map(([code, name]) => ({ code, name }));
const CURRENCY_CODES = new Set(CURRENCY_PAIRS.map(([code]) => code));
export const DEFAULT_CURRENCY = 'ZAR';

export function normalizeCurrency(value: unknown): string {
  const code = String(value ?? '').trim().toUpperCase();
  return CURRENCY_CODES.has(code) ? code : DEFAULT_CURRENCY;
}

export function currencyName(code: unknown): string {
  const c = normalizeCurrency(code);
  return CURRENCY_PAIRS.find(([x]) => x === c)?.[1] || c;
}

/** Format a price with the selected currency, e.g. "$12,500" or "CA$12,500". */
export function formatMoney(value: unknown, currencyCode: unknown = DEFAULT_CURRENCY): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const code = normalizeCurrency(currencyCode);
  const lower = raw.toLowerCase();
  const suffix = lower.includes('/month') ? ' / month' : /\bpm$/.test(lower) ? ' pm' : '';
  const cleaned = raw.replace(/[^0-9.,-]/g, '').replace(/,/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return raw;
  try {
    return new Intl.NumberFormat(code === 'ZAR' ? 'en-ZA' : 'en-US', {
      style: 'currency', currency: code, currencyDisplay: 'symbol',
      minimumFractionDigits: 0, maximumFractionDigits: 2,
    }).format(num) + suffix;
  } catch {
    return `${code} ${num.toLocaleString('en-US')}${suffix}`;
  }
}

/** Format a price with both symbol and ISO code, e.g. "$12,500 USD". */
export function formatMoneyWithCode(value: unknown, currencyCode: unknown = DEFAULT_CURRENCY): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const code = normalizeCurrency(currencyCode);
  const formatted = formatMoney(raw, code);
  if (formatted.toUpperCase().includes(code)) return formatted;
  return `${formatted} ${code}`;
}

/** Prompt fragment: keep the chosen currency exactly in AI output. */
export function currencyPrompt(currencyCode: unknown): string {
  const code = normalizeCurrency(currencyCode);
  const name = currencyName(code);
  const example = formatMoney(1250000, code);
  return `${code} (${name}) — write every price in ${code} with its currency symbol and thousands separators, e.g. ${example}; never convert or change the currency`;
}
