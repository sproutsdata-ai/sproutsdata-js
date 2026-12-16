/**
 * US dollars, as the API writes them: exact decimal strings (`"0.00595"`), up to five decimal
 * places, since a price can be a fraction of a cent. Never a float: these helpers work on the
 * string and on `bigint` milli-cents (one milli-cent is $0.00001), the unit the ledger keeps.
 * One old credit is one cent (1,000 milli-cents).
 */

import { ClientValidationError } from './errors.js';

/** Milli-cents in one US dollar: the API's smallest amount is $0.00001. */
export const MILLI_PER_USD = 100_000n;
const PLACES = 5;
const USD = /^(-)?([0-9]+)(?:\.([0-9]{1,5}))?$/;

/**
 * `usd` (a decimal string such as `"0.00595"` or `"10"`) in milli-cents, exactly.
 *
 * @throws {ClientValidationError} Not a decimal number, or more than five decimal places (which
 *   would have to be rounded: refused rather than silently truncated).
 */
export function usdToMilli(usd: string): bigint {
  const match = USD.exec(usd.trim());
  if (match === null) {
    throw new ClientValidationError(`A US dollar amount is a decimal string with at most five decimal places, not ${JSON.stringify(usd)}.`);
  }
  const [, sign, whole = '0', fraction = ''] = match;
  const milli = BigInt(whole) * MILLI_PER_USD + BigInt(fraction.padEnd(PLACES, '0'));
  return sign === '-' ? -milli : milli;
}

/** `milli` milli-cents as the API writes US dollars: exact, at least two decimal places (`"0.00595"`, `"10.00"`). */
export function milliToUsd(milli: bigint | number): string {
  const value = BigInt(milli);
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  const whole = magnitude / MILLI_PER_USD;
  let fraction = (magnitude % MILLI_PER_USD).toString().padStart(PLACES, '0');
  while (fraction.length > 2 && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  return `${negative ? '-' : ''}${whole.toString()}.${fraction}`;
}

/**
 * `milli` milli-cents for people to read. `'price'` (the default): exact, at least two decimal
 * places (`"$0.00595"`, `"$1.00"`). `'balance'`: two decimal places, rounded down (`"$12.34"`),
 * so a balance never reads as more than can be spent.
 */
export function formatUsd(milli: bigint | number, mode: 'balance' | 'price' = 'price'): string {
  const value = BigInt(milli);
  if (mode === 'price') {
    const text = milliToUsd(value);
    return text.startsWith('-') ? `-$${text.slice(1)}` : `$${text}`;
  }
  const cent = 1_000n;
  const floored = value >= 0n ? value - (value % cent) : value - (((value % cent) + cent) % cent);
  const text = milliToUsd(floored);
  const [whole = '0', fraction = ''] = text.replace('-', '').split('.');
  return `${floored < 0n ? '-' : ''}$${whole}.${fraction.padEnd(2, '0').slice(0, 2)}`;
}

/** An old credit figure (one credit is one cent) in milli-cents, for an answer without its dollar twin. */
export function creditsToMilli(credits: number): bigint {
  return BigInt(Math.round(credits * 1000));
}
