/**
 * The bodies of `POST /v1/entities/*`, checked as the server checks them. Every lookup reads
 * its values by `by`, from one vocabulary (`auto`, `id`, `domain`, `li_url`, `name`), `auto` by
 * default. Companies and people are looked up by domain, LinkedIn URL or name, or by internal
 * record id (`by: 'id'`; `by: null` sends `id` too); documents by id, and news, market reports,
 * funding rounds and job openings by name too. A search row's
 * `d1_...` id is a document id.
 *
 * A company or person name can match several records: each value answers every candidate, up
 * to 10. A person's value may carry their employer (`{ name, company }`) to tell namesakes
 * apart. A lookup answers 50 records a page; the next page is the same body with `cursor`.
 */

import type * as W from '../generated/wire.js';
import type { CompanyLookupParams, PersonLookupParams } from '../types/index.js';
import { isObject, refuse } from './build.js';
import { checkShape } from './shape.js';

/** Values resolved by `by` are classified one by one. */
export const MAX_RESOLVED = 50;

/** The `by` a person's `{ name, company }` value is read under (the server's `PersonLookup`). */
const NAMED_WITH_EMPLOYER: ReadonlySet<string> = new Set(['name', 'auto']);

/** A company lookup's body: `by` defaults to `auto`, `fields` is applied by the SDK, not sent. */
export function companyBody(what: string, params: CompanyLookupParams): W.CompanyLookup {
  const by = params.by === undefined ? 'auto' : (params.by ?? 'id');
  const body: W.CompanyLookup = { ids: params.ids, by, ...cursorOf(params) };
  return checked(what, body, 'CompanyLookup', by !== 'id', 'resolving by `by`');
}

/** A person lookup's body, as `companyBody`; a `{ name, company }` value needs `by` `name` or `auto`. */
export function personBody(what: string, params: PersonLookupParams): W.PersonLookup {
  const by = params.by === undefined ? 'auto' : (params.by ?? 'id');
  // The API refuses only a value that names an employer (`PersonLookup.companies()`).
  if (Array.isArray(params.ids) && params.ids.some(namesEmployer) && !NAMED_WITH_EMPLOYER.has(by)) {
    refuse(what, '`{name, company}` values need `by` `name` or `auto`');
  }
  const body: W.PersonLookup = { ids: params.ids, by, ...cursorOf(params) };
  return checked(what, body, 'PersonLookup', by !== 'id', 'resolving by `by`');
}

function namesEmployer(value: unknown): boolean {
  return isObject(value) && typeof value['company'] === 'string' && value['company'] !== '';
}

/** A lookup by id of a patent, trend or academic report. */
export function documentBody(what: string, params: W.DocumentLookup): W.DocumentLookup {
  return checked(what, params, 'DocumentLookup', false, '');
}

/** A news, market report, funding round or job opening lookup, by id or name (`auto` by default). */
export function namedDocumentBody(what: string, params: W.NamedDocumentLookup): W.NamedDocumentLookup {
  return checked(what, params, 'NamedDocumentLookup', params.by !== 'id', 'a name search');
}

/** `cursor` when one was given: the server reads an absent one as the first page. */
function cursorOf(params: { readonly cursor?: string | null }): { readonly cursor?: string } {
  return typeof params.cursor === 'string' ? { cursor: params.cursor } : {};
}

function checked<T extends { readonly ids: readonly unknown[] }>(what: string, body: T, type: string, resolving: boolean, reason: string): T {
  if (typeof body.ids === 'string') refuse(what, 'ids must be a list of values, not one string');
  checkShape(what, body, type);
  checkValues(what, body.ids, type === 'PersonLookup');
  // The API caps how many values it resolves one by one; ids it takes many more of.
  if (resolving && body.ids.length > MAX_RESOLVED) {
    refuse(what, `${reason} is capped at ${String(MAX_RESOLVED)} per call (got ${String(body.ids.length)}): each one is classified or can match several records`);
  }
  return body;
}

/** Each value is a string, or (a person's only) a `{ name, company }` the server would accept. */
function checkValues(what: string, ids: readonly unknown[], named: boolean): void {
  ids.forEach((value, index) => {
    const path = `ids[${String(index)}]`;
    if (named && isObject(value)) checkShape(what, value, 'PersonName', path);
    else if (typeof value !== 'string') refuse(what, `${path}: must be a string`);
  });
}
