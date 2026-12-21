export interface Country {
  code: string;
  name: string;
  aliases?: string[];
}

/** The South African site only lists South Africa as a country. */
export const DEFAULT_COUNTRY = 'South Africa';
export const COUNTRIES: Country[] = [
  { code: 'ZA', name: DEFAULT_COUNTRY, aliases: ['RSA', 'SA'] },
];
