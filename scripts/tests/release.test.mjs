import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RELEASE_PACKAGES, planReleases, publisherProblems } from '../lib/release.mjs';

const SDK = 'sproutsdata';
const LANGCHAIN = '@sproutsdata.ai/langchain';
const AI_SDK = '@sproutsdata.ai/ai-sdk';

/** The three packages at the given versions, the adapters needing `sproutsdata` in `peer`. */
function packages({ sdk = '0.2.0', langchain = '0.2.0', aiSdk = '0.2.0', peer = '>=0.2.0 <0.3.0' } = {}) {
  const adapter = (name, version) => ({ name, version, peerDependencies: { '@langchain/core': '^1.0.0', [SDK]: peer } });
  return [
    { dir: 'packages/sdk', tagPrefix: 'v', manifest: { name: SDK, version: sdk } },
    { dir: 'packages/langchain', tagPrefix: 'langchain-v', manifest: adapter(LANGCHAIN, langchain) },
    { dir: 'packages/ai-sdk', tagPrefix: 'ai-sdk-v', manifest: adapter(AI_SDK, aiSdk) },
  ];
}

/** What npm holds today: 0.0.1 and 0.1.0 of each, plus the staged-publishing placeholder. */
function registry(extra = {}) {
  const today = { versions: ['0.0.0-stage', '0.0.1', '0.1.0'], latest: '0.1.0' };
  return new Map([
    [SDK, extra[SDK] ?? today],
    [LANGCHAIN, extra[LANGCHAIN] ?? today],
    [AI_SDK, extra[AI_SDK] ?? today],
  ]);
}

const TODAY_TAGS = new Set(['v0.0.1', 'langchain-v0.0.1', 'ai-sdk-v0.0.1']);
const actions = (plan) => plan.releases.map((r) => `${r.action} ${r.name}@${r.version}`);

describe('RELEASE_PACKAGES', () => {
  it('publishes the sdk before the adapters that depend on it', () => {
    assert.deepEqual(
      RELEASE_PACKAGES.map((p) => p.dir),
      ['packages/sdk', 'packages/langchain', 'packages/ai-sdk'],
    );
  });
});

describe('planReleases', () => {
  it('publishes every package whose version npm does not have, in order', () => {
    const plan = planReleases(packages(), registry(), TODAY_TAGS);
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(plan.releases, [
      { dir: 'packages/sdk', name: SDK, version: '0.2.0', tag: 'v0.2.0', distTag: 'latest', action: 'publish' },
      { dir: 'packages/langchain', name: LANGCHAIN, version: '0.2.0', tag: 'langchain-v0.2.0', distTag: 'latest', action: 'publish' },
      { dir: 'packages/ai-sdk', name: AI_SDK, version: '0.2.0', tag: 'ai-sdk-v0.2.0', distTag: 'latest', action: 'publish' },
    ]);
  });

  it('does nothing for versions that are on npm and tagged', () => {
    const plan = planReleases(
      packages({ sdk: '0.0.1', langchain: '0.0.1', aiSdk: '0.0.1', peer: '>=0.0.1 <0.1.0' }),
      registry(),
      TODAY_TAGS,
    );
    assert.deepEqual(plan, {
      releases: [],
      released: [`${SDK}@0.0.1`, `${LANGCHAIN}@0.0.1`, `${AI_SDK}@0.0.1`],
      errors: [],
    });
  });

  it('only tags and releases a version that is on npm without a tag (a run that failed after publishing)', () => {
    const plan = planReleases(packages({ sdk: '0.1.0', peer: '>=0.1.0 <0.3.0' }), registry(), TODAY_TAGS);
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(actions(plan), [
      `release-only ${SDK}@0.1.0`,
      `publish ${LANGCHAIN}@0.2.0`,
      `publish ${AI_SDK}@0.2.0`,
    ]);
  });

  it('refuses a version that is tagged but not on npm, and the adapters that need it', () => {
    const plan = planReleases(packages(), registry(), new Set([...TODAY_TAGS, 'v0.2.0']));
    assert.equal(plan.errors[0], `${SDK}: tag v0.2.0 exists but npm has no 0.2.0; delete the tag or bump the version`);
    assert.equal(plan.errors.length, 3);
    assert.deepEqual(plan.releases, []);
  });

  it("refuses a version lower than npm's latest", () => {
    const plan = planReleases(
      packages({ sdk: '0.0.5' }),
      registry({ [SDK]: { versions: ['0.0.1', '0.1.0'], latest: '0.1.0' } }),
      TODAY_TAGS,
    );
    assert.ok(plan.errors.includes(`${SDK}: 0.0.5 is lower than 0.1.0, npm's latest`));
    assert.ok(!actions(plan).includes(`publish ${SDK}@0.0.5`));
  });

  it('publishes a prerelease under next, even below latest', () => {
    const plan = planReleases(packages({ sdk: '0.0.2-rc.1', peer: '>=0.1.0 <0.2.0' }), registry(), TODAY_TAGS);
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.releases[0].distTag, 'next');
    assert.equal(plan.releases[1].distTag, 'latest');
  });

  it('accepts a peer range met by a version on npm', () => {
    const plan = planReleases(packages({ sdk: '0.1.0', peer: '>=0.1.0 <0.2.0' }), registry(), new Set([...TODAY_TAGS, 'v0.1.0']));
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(actions(plan), [`publish ${LANGCHAIN}@0.2.0`, `publish ${AI_SDK}@0.2.0`]);
  });

  it('refuses an adapter whose peer range nothing on npm or earlier in the run meets', () => {
    const plan = planReleases(packages({ sdk: '0.1.0', peer: '>=0.2.0 <0.3.0' }), registry(), new Set([...TODAY_TAGS, 'v0.1.0']));
    const need = 'needs sproutsdata@>=0.2.0 <0.3.0, which matches no version on npm and none published before it in this release';
    assert.deepEqual(plan.errors, [`${LANGCHAIN} 0.2.0: ${need}`, `${AI_SDK} 0.2.0: ${need}`]);
    assert.deepEqual(plan.releases, []);
  });

  it('counts a dependency published later in the run as unavailable', () => {
    const [sdk, langchain, aiSdk] = packages();
    const plan = planReleases([langchain, sdk, aiSdk], registry(), TODAY_TAGS);
    assert.equal(plan.errors.length, 1);
    assert.match(plan.errors[0], /^@sproutsdata\.ai\/langchain 0\.2\.0: needs sproutsdata/);
    assert.deepEqual(actions(plan), [`publish ${SDK}@0.2.0`, `publish ${AI_SDK}@0.2.0`]);
  });

  it('treats a package npm does not have as having no versions', () => {
    const plan = planReleases(packages(), new Map(), new Set());
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.releases.length, 3);
  });

  it('refuses a version that is not semver', () => {
    const plan = planReleases(packages({ sdk: 'next' }), registry(), TODAY_TAGS);
    assert.ok(plan.errors.includes(`${SDK}: version 'next' in packages/sdk/package.json is not a semver version`));
  });
});

describe('publisherProblems', () => {
  const provenance = { attestations: { provenance: { predicateType: 'https://slsa.dev/provenance/v1' } } };

  it('passes a trusted-publishing upload from GitHub Actions with provenance', () => {
    const doc = { _npmUser: { name: 'GitHub Actions', trustedPublisher: { id: 'github' } }, dist: provenance };
    assert.deepEqual(publisherProblems(doc), []);
  });

  it("names the person when a person's token published it", () => {
    const doc = { _npmUser: { name: 'someone', email: 'someone@example.com' }, dist: {} };
    assert.deepEqual(publisherProblems(doc), [
      'published by someone, not by GitHub Actions through trusted publishing',
      'has no provenance attestation',
    ]);
  });

  it('refuses a trusted-publishing upload without provenance', () => {
    const doc = { _npmUser: { name: 'GitHub Actions', trustedPublisher: { id: 'github' } }, dist: {} };
    assert.deepEqual(publisherProblems(doc), ['has no provenance attestation']);
  });

  it('refuses a document with no publisher at all', () => {
    assert.deepEqual(publisherProblems({ dist: provenance }), [
      'published by an unknown publisher, not by GitHub Actions through trusted publishing',
    ]);
  });
});
