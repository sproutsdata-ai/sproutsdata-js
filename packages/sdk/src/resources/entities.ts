/**
 * Records by identifier: companies, people, and each document kind. Billed once per value
 * found, however many records it shows. Every lookup answers one row per value sent, found
 * values first (not in the order sent): `entityHit(answer, value)` finds a value's row,
 * `missingValues(answer)` lists the values that matched nothing, and `recordsOf(hit)` reads a
 * row's matches as typed records. A name can match several records: its row shows every
 * candidate, up to 10, each with how it matched (`match`: `exact`, `contains`, or `fuzzy` for a
 * typo match, a suggestion), and says how many match in all (`total`, `has_more`). A lookup
 * answers 50 records a page, never splitting a value's: while `has_more`, call again with the
 * same params and `cursor: answer.next_cursor`.
 */

import type { RequestOptions } from '../core/transport.js';
import type * as W from '../generated/wire.js';
import { companyBody, documentBody, namedDocumentBody, personBody } from '../requests/entities.js';
import type { CompanyLookupParams, PersonLookupParams } from '../types/index.js';
import { Resource } from './resource.js';

type Projected = readonly string[] | undefined;

/** Look records up by identifier. */
export class Entities extends Resource {
  /**
   * Companies by domain, LinkedIn URL or name: up to 50 resolved by `by` (default `auto`, each
   * value classified), or up to 1,000 internal record ids with `by: 'id'` (`null` is the same). `fields` keeps only those
   * fields of each record (and its `id`, and how it matched), applied by the SDK: the company lookup takes none.
   * `cursor` is the previous page's `next_cursor`, sent with the same params.
   */
  async companies(params: CompanyLookupParams, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    const answer = await this.json('entitiesCompanies', { body: companyBody('entities.companies', params) }, options);
    return project(answer, params.fields);
  }

  /**
   * People by LinkedIn URL or name (`by` defaults to `auto`), as `companies`. A name may carry
   * the person's employer, `{ name, company }` (a domain, LinkedIn company page or name), to tell
   * namesakes apart; it needs `by` `name` or `auto`.
   */
  async people(params: PersonLookupParams, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    const answer = await this.json('entitiesPeople', { body: personBody('entities.people', params) }, options);
    return project(answer, params.fields);
  }

  /**
   * `people` under its old name, on the route's old path (`/v1/entities/persons`). It keeps
   * working, with the same params and answer; new code should call `people`.
   */
  async persons(params: PersonLookupParams, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    const answer = await this.json('entitiesPersons', { body: personBody('entities.persons', params) }, options);
    return project(answer, params.fields);
  }

  /** Patents by id (up to 100), such as a search row's `d1_...` id; `by` (`auto` or `id`) may be left out. `fields` is sent. */
  async patents(params: W.DocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesPatents', { body: documentBody('entities.patents', params) }, options);
  }

  /** Trends by id (up to 100), as `patents`. */
  async trends(params: W.DocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesTrends', { body: documentBody('entities.trends', params) }, options);
  }

  /** Academic reports by id (up to 100), as `patents`. */
  async academicReports(params: W.DocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesAcademicReports', { body: documentBody('entities.academicReports', params) }, options);
  }

  /**
   * News articles by headline or by id: 50 headlines or 100 ids. The default `by` (`auto`) reads
   * the values as ids when every one is a search row's `d1_...` id, and as headlines otherwise;
   * `by: 'id'` or `by: 'name'` says which.
   */
  async news(params: W.NamedDocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesNews', { body: namedDocumentBody('entities.news', params) }, options);
  }

  /** Market reports by title or by id, as `news`. */
  async marketReports(params: W.NamedDocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesMarketReports', { body: namedDocumentBody('entities.marketReports', params) }, options);
  }

  /** Funding rounds by the raising company's name or by id, as `news`. */
  async fundings(params: W.NamedDocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesFundings', { body: namedDocumentBody('entities.fundings', params) }, options);
  }

  /** Job openings by role or by id, as `news`. */
  async jobOpenings(params: W.NamedDocumentLookup, options?: RequestOptions): Promise<W.EntitiesEnvelope> {
    return this.json('entitiesJobOpenings', { body: namedDocumentBody('entities.jobOpenings', params) }, options);
  }
}

/** What a record keeps whatever `fields` names: what it is, and the value that found it and how. */
const ALWAYS = ['id', 'query', 'matched_by', 'match'] as const;

/** `answer` with each match cut down to `fields` and `ALWAYS`. */
function project(answer: W.EntitiesEnvelope, fields: Projected): W.EntitiesEnvelope {
  if (fields === undefined) return answer;
  const keep = new Set<string>([...fields, ...ALWAYS]);
  const only = (match: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> =>
    Object.fromEntries(Object.entries(match).filter(([name]) => keep.has(name)));
  return { ...answer, results: answer.results.map((hit) => ({ ...hit, matches: hit.matches.map(only) })) };
}
