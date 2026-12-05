/**
 * One planned call, made on the public client. Every lookup category goes through an
 * exhaustive table: a category added to the spec without a method here fails to compile.
 */

import type { CompanyBy, DocumentBy, EntitiesEnvelope, PersonBy, PersonName, SearchEnvelope, SproutsData } from '../index.js';
import type { LookupCategory, LookupPlan, PagePlan } from './plan.js';

const COMPANY_BY: readonly CompanyBy[] = ['auto', 'domain', 'li_url', 'name'];
const PERSON_BY: readonly PersonBy[] = ['auto', 'li_url', 'name'];
const DOCUMENT_BY: readonly DocumentBy[] = ['id', 'name'];

/** `{ by }` when `value` is one of `allowed` (the plan has already refused any other), else nothing. */
function byOf<T extends string>(value: string | undefined, allowed: readonly T[]): { readonly by?: T } {
  const by = allowed.find((candidate) => candidate === value);
  return by === undefined ? {} : { by };
}

/** The page a search or look-alike plan asks for. */
export async function executePage(client: SproutsData, plan: PagePlan): Promise<SearchEnvelope> {
  switch (plan.tool) {
    case 'sprouts_search':
      return client.search(plan.params);
    case 'sprouts_similar':
      return client.similar(plan.params);
  }
}

/** What any lookup carries beside its values and `by`: the fields to keep, and the page to read. */
interface Extra {
  readonly fields?: readonly string[];
  readonly cursor?: string;
}

type Lookup = (entities: SproutsData['entities'], plan: LookupPlan, extra: Extra) => Promise<EntitiesEnvelope>;

/** Each category's `client.entities` method: a `Record` over the category union, so none is missing. */
const LOOKUPS: Readonly<Record<LookupCategory, Lookup>> = {
  company: (entities, { ids, by }, extra) => entities.companies({ ids, ...byOf(by, COMPANY_BY), ...extra }),
  person: (entities, { ids, by, employers }, extra) => entities.persons({ ids: withEmployers(ids, employers), ...byOf(by, PERSON_BY), ...extra }),
  patent: (entities, { ids }, extra) => entities.patents({ ids, ...extra }),
  trend: (entities, { ids }, extra) => entities.trends({ ids, ...extra }),
  academic_report: (entities, { ids }, extra) => entities.academicReports({ ids, ...extra }),
  news_article: (entities, { ids, by }, extra) => entities.news({ ids, ...byOf(by, DOCUMENT_BY), ...extra }),
  market_report: (entities, { ids, by }, extra) => entities.marketReports({ ids, ...byOf(by, DOCUMENT_BY), ...extra }),
  funding_round: (entities, { ids, by }, extra) => entities.fundings({ ids, ...byOf(by, DOCUMENT_BY), ...extra }),
  job_opening: (entities, { ids, by }, extra) => entities.jobOpenings({ ids, ...byOf(by, DOCUMENT_BY), ...extra }),
};

/** Each id, as `{ name, company }` where it has an employer (`''` and blanks have none). */
function withEmployers(ids: readonly string[], employers: readonly string[] | undefined): (string | PersonName)[] {
  return ids.map((name, index) => {
    const company = employers?.[index]?.trim() ?? '';
    return company === '' ? name : { name, company };
  });
}

/** The answer to a lookup plan, from the method of its category. */
export async function executeLookup(client: SproutsData, plan: LookupPlan): Promise<EntitiesEnvelope> {
  const extra: Extra = {
    ...(plan.fields === undefined ? {} : { fields: plan.fields }),
    ...(plan.cursor === undefined ? {} : { cursor: plan.cursor }),
  };
  return LOOKUPS[plan.category](client.entities, plan, extra);
}
