/** Country entry of the mobile number picker: flag, dial code and the allowed length of the national number. */
export interface PhoneCountry {
    /** ISO 3166-1 alpha-2 code (also used for the flag image) */
    code: string;
    name: string;
    /** international dial code incl. '+', e.g. '+91' */
    dial: string;
    /** shortest / longest national number (digits only, without the dial code and trunk prefix 0) */
    min: number;
    max: number;
}

const c = (code: string, name: string, dial: string, min: number, max: number = min): PhoneCountry => ({
    code,
    name,
    dial,
    min,
    max,
});

/** Singapore is the default (old_hrms was Singapore only: +65, 8 digits). */
export const DEFAULT_PHONE_COUNTRY_CODE = 'SG';

export const PHONE_COUNTRIES: PhoneCountry[] = [
    c('SG', 'Singapore', '+65', 8),
    c('IN', 'India', '+91', 10),
    c('MY', 'Malaysia', '+60', 9, 10),
    c('ID', 'Indonesia', '+62', 9, 12),
    c('PH', 'Philippines', '+63', 10),
    c('TH', 'Thailand', '+66', 9),
    c('VN', 'Vietnam', '+84', 9),
    c('MM', 'Myanmar', '+95', 8, 10),
    c('KH', 'Cambodia', '+855', 8, 9),
    c('LA', 'Laos', '+856', 8, 10),
    c('BN', 'Brunei', '+673', 7),
    c('HK', 'Hong Kong', '+852', 8),
    c('MO', 'Macau', '+853', 8),
    c('CN', 'China', '+86', 11),
    c('TW', 'Taiwan', '+886', 9),
    c('JP', 'Japan', '+81', 10),
    c('KR', 'South Korea', '+82', 9, 10),
    c('MN', 'Mongolia', '+976', 8),
    c('LK', 'Sri Lanka', '+94', 9),
    c('BD', 'Bangladesh', '+880', 10),
    c('PK', 'Pakistan', '+92', 10),
    c('NP', 'Nepal', '+977', 10),
    c('BT', 'Bhutan', '+975', 8),
    c('MV', 'Maldives', '+960', 7),
    c('AE', 'United Arab Emirates', '+971', 9),
    c('SA', 'Saudi Arabia', '+966', 9),
    c('QA', 'Qatar', '+974', 8),
    c('KW', 'Kuwait', '+965', 8),
    c('BH', 'Bahrain', '+973', 8),
    c('OM', 'Oman', '+968', 8),
    c('JO', 'Jordan', '+962', 9),
    c('IL', 'Israel', '+972', 9),
    c('TR', 'Turkey', '+90', 10),
    c('IR', 'Iran', '+98', 10),
    c('IQ', 'Iraq', '+964', 10),
    c('EG', 'Egypt', '+20', 10),
    c('ZA', 'South Africa', '+27', 9),
    c('NG', 'Nigeria', '+234', 10),
    c('KE', 'Kenya', '+254', 9),
    c('GB', 'United Kingdom', '+44', 10),
    c('IE', 'Ireland', '+353', 9),
    c('FR', 'France', '+33', 9),
    c('DE', 'Germany', '+49', 10, 11),
    c('NL', 'Netherlands', '+31', 9),
    c('BE', 'Belgium', '+32', 9),
    c('CH', 'Switzerland', '+41', 9),
    c('AT', 'Austria', '+43', 10, 13),
    c('IT', 'Italy', '+39', 9, 10),
    c('ES', 'Spain', '+34', 9),
    c('PT', 'Portugal', '+351', 9),
    c('SE', 'Sweden', '+46', 9),
    c('NO', 'Norway', '+47', 8),
    c('DK', 'Denmark', '+45', 8),
    c('FI', 'Finland', '+358', 9, 10),
    c('PL', 'Poland', '+48', 9),
    c('GR', 'Greece', '+30', 10),
    c('RU', 'Russia', '+7', 10),
    c('US', 'United States', '+1', 10),
    c('CA', 'Canada', '+1', 10),
    c('MX', 'Mexico', '+52', 10),
    c('BR', 'Brazil', '+55', 11),
    c('AR', 'Argentina', '+54', 10),
    c('AU', 'Australia', '+61', 9),
    c('NZ', 'New Zealand', '+64', 8, 10),
];

export function flagUrl(code: string): string {
    return `https://flagcdn.com/w40/${code.toLowerCase()}.png`;
}

export function findPhoneCountry(code: string): PhoneCountry {
    return PHONE_COUNTRIES.find((p) => p.code === code) ?? PHONE_COUNTRIES[0];
}

/** Human readable length rule, e.g. "10 digits" / "9-10 digits". */
export function phoneLengthLabel(country: PhoneCountry): string {
    return country.min === country.max ? `${country.max} digits` : `${country.min}-${country.max} digits`;
}

/**
 * Splits a stored mobile ("+91 9876543210", or old_hrms style plain digits) into country + national number.
 * Plain digits fall back to Singapore, the old_hrms default. Of countries sharing a dial code the first in the list wins.
 */
export function parseMobile(stored: string | null | undefined): { country: PhoneCountry; number: string } {
    const fallback = findPhoneCountry(DEFAULT_PHONE_COUNTRY_CODE);
    const value = (stored ?? '').trim();
    if (!value.startsWith('+')) {
        return { country: fallback, number: value.replace(/\D/g, '') };
    }
    const compact = value.replace(/[\s-]/g, '');
    // longest dial code first so '+971' is not taken for '+9'-style prefixes
    const match = [...PHONE_COUNTRIES]
        .sort((a, b) => b.dial.length - a.dial.length)
        .find((p) => compact.startsWith(p.dial));
    if (!match) {
        return { country: fallback, number: compact.replace(/\D/g, '') };
    }
    const country = PHONE_COUNTRIES.find((p) => p.dial === match.dial) ?? match;
    return { country, number: compact.slice(match.dial.length).replace(/\D/g, '') };
}
