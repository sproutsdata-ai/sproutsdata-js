/**
 * What every request builder shares: refusing locally, and leaving unset fields out.
 *
 * A refusal says `what: reason`, in the server's words where it has some, so the error a
 * caller reads is the one the server would have sent, without the round trip.
 */

import { ClientValidationError } from '../core/errors.js';

/** A plain object (not an array, not null). */
export function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A value that was given: neither `undefined` nor `null` (the server reads both as absent). */
export function present(value: unknown): boolean {
  return value !== undefined && value !== null;
}

/**
 * A string's length as the API counts it: in characters (code points), not UTF-16 units, so a
 * character outside the Basic Multilingual Plane (an emoji) counts once, as it does there.
 */
export function chars(text: string): number {
  let count = 0;
  for (const _ of text) count += 1;
  return count;
}

// The API trims as Python's `str.strip` does, so blank means Python's whitespace (U+001C to
// U+001F and U+0085 included, U+FEFF not), not `String.prototype.trim`'s.
const PYTHON_WHITESPACE: ReadonlySet<string> = new Set([
  ...'\t\n\v\f\r \u001c\u001d\u001e\u001f\u0085\u00a0\u1680\u2028\u2029\u202f\u205f\u3000'.split(''),
  ...Array.from({ length: 11 }, (_, i) => String.fromCharCode(0x2000 + i)),
]);

/** Whether `text` is blank as the API reads it (Python's `not text.strip()`). */
export function isBlank(text: string): boolean {
  for (const char of text) if (!PYTHON_WHITESPACE.has(char)) return false;
  return true;
}

/** `text` with its runs of whitespace collapsed to one space and its ends trimmed, as Python's `" ".join(text.split())`. */
export function collapse(text: string): string {
  const words: string[] = [];
  let word = '';
  for (const char of text) {
    if (PYTHON_WHITESPACE.has(char)) {
      if (word !== '') words.push(word);
      word = '';
    } else word += char;
  }
  if (word !== '') words.push(word);
  return words.join(' ');
}

/** Refuse a request locally, as the server would. */
export function refuse(what: string, reason: string): never {
  throw new ClientValidationError(`${what}: ${reason}`);
}

/** A page size (or page number) the server accepts: 1 to `maximum`. */
export function checkLimit(what: string, name: string, value: number | undefined, maximum: number): void {
  if (value !== undefined && !(Number.isInteger(value) && value >= 1 && value <= maximum)) {
    refuse(what, `${name} must be an integer between 1 and ${String(maximum)} (got ${String(value)})`);
  }
}

/** A query string the server accepts: 1 to `maximum` characters. */
export function checkText(what: string, name: string, value: string | undefined, maximum: number): void {
  if (value !== undefined && !(chars(value) >= 1 && chars(value) <= maximum)) {
    refuse(what, `${name} must be 1 to ${String(maximum)} characters (got ${String(chars(value))})`);
  }
}

/** At least one row wanted; `undefined` means every row. */
export function checkMaxResults(what: string, maxResults: number | undefined): void {
  if (maxResults !== undefined && !(Number.isInteger(maxResults) && maxResults >= 1)) {
    refuse(what, `maxResults must be a whole number of at least 1, or omitted for every row (got ${String(maxResults)})`);
  }
}
