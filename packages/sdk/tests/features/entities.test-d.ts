/** N8, N9: a person's value may carry their employer, a company's may not; every lookup takes `cursor`. */

import { describe, expectTypeOf, it } from 'vitest';

import type { CompanyLookupParams, PersonLookupParams, PersonName } from '../../src/types/index.js';

describe('lookup parameter types', () => {
  it('N8: a person is a string or a name with its employer; a company only a string', () => {
    expectTypeOf<{ ids: ['Ada Example', { name: 'Jane Doe'; company: 'stripe.com' }]; by: 'name' }>().toExtend<PersonLookupParams>();
    expectTypeOf<PersonName>().toExtend<PersonLookupParams['ids'][number]>();
    // @ts-expect-error: a company lookup takes identifiers, not a name with an employer
    const company: CompanyLookupParams = { ids: [{ name: 'Acme' }] };
    expectTypeOf(company).toBeObject();
  });

  it('N9: the next page is the same params with its cursor', () => {
    expectTypeOf<{ ids: ['Example Robotics']; by: 'name'; cursor: 'c2' }>().toExtend<CompanyLookupParams>();
  });
});
