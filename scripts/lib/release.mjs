// What a release publishes, decided from facts gathered elsewhere (package.json files, the npm
// registry, the repository's tags), so every decision here is a pure function with tests
// (scripts/tests/release.test.mjs). release-plan.mjs gathers the facts; check-published.mjs
// asks `publisherProblems` about each version the workflow uploaded.

import semver from 'semver';

/**
 * The packages this repository publishes, in publishing order: each comes after every package
 * it depends on, so a dependency is on npm before anything that needs it. The core SDK owns the
 * plain `v*` tags; an adapter's tags carry its directory name, as in sproutsdata-py.
 */
export const RELEASE_PACKAGES = [
  { dir: 'packages/sdk', tagPrefix: 'v' },
  { dir: 'packages/langchain', tagPrefix: 'langchain-v' },
  { dir: 'packages/ai-sdk', tagPrefix: 'ai-sdk-v' },
];

/**
 * @typedef {{ dir: string, tagPrefix: string, manifest: { name: string, version: string,
 *   dependencies?: Record<string, string>, peerDependencies?: Record<string, string> } }} Package
 * @typedef {{ versions: string[], latest: string | null }} Published   what npm holds of a package
 * @typedef {{ dir: string, name: string, version: string, tag: string, distTag: 'latest' | 'next',
 *   action: 'publish' | 'release-only' }} Release
 */

/**
 * Decides, for each package's current version, what the release does with it:
 *
 *   on npm   tag    action
 *   no       no     publish, then tag and GitHub Release
 *   yes      no     release-only: tag and GitHub Release (a run that published, then failed)
 *   yes      yes    nothing; it has been released
 *   no       yes    error: a tag names a version npm does not have
 *
 * A version to publish is also refused when it is lower than npm's `latest`, or when a
 * dependency's range (dependencies or peerDependencies, on another package of this repository)
 * matches no version on npm and none published before it in this run. A prerelease
 * (`0.3.0-rc.1`) publishes under the `next` dist-tag, so `npm install` keeps resolving `latest`.
 *
 * @param {Package[]} packages in publishing order
 * @param {Map<string, Published>} registry by package name; a missing name is a package npm does not have
 * @param {Set<string>} tags the repository's tag names
 * @returns {{ releases: Release[], released: string[], errors: string[] }}
 */
export function planReleases(packages, registry, tags) {
  const ours = new Set(packages.map((pkg) => pkg.manifest.name));
  /** @type {Map<string, string>} name -> version this run publishes */
  const publishing = new Map();
  const releases = [];
  const released = [];
  const errors = [];

  for (const pkg of packages) {
    const { name, version } = pkg.manifest;
    if (semver.valid(version) === null) {
      errors.push(`${name}: version '${version}' in ${pkg.dir}/package.json is not a semver version`);
      continue;
    }
    const tag = `${pkg.tagPrefix}${version}`;
    const { versions, latest } = registry.get(name) ?? { versions: [], latest: null };
    const onNpm = versions.includes(version);
    const tagged = tags.has(tag);
    const distTag = semver.prerelease(version) === null ? 'latest' : 'next';
    const release = { dir: pkg.dir, name, version, tag, distTag };

    if (onNpm && tagged) {
      released.push(`${name}@${version}`);
      continue;
    }
    if (tagged) {
      errors.push(`${name}: tag ${tag} exists but npm has no ${version}; delete the tag or bump the version`);
      continue;
    }
    if (onNpm) {
      releases.push({ ...release, action: 'release-only' });
      continue;
    }

    const problems = [];
    if (distTag === 'latest' && latest !== null && semver.lt(version, latest)) {
      problems.push(`${name}: ${version} is lower than ${latest}, npm's latest`);
    }
    const needs = { ...pkg.manifest.dependencies, ...pkg.manifest.peerDependencies };
    for (const [dependency, range] of Object.entries(needs)) {
      if (!ours.has(dependency)) continue;
      const available = [...(registry.get(dependency)?.versions ?? [])];
      if (publishing.has(dependency)) available.push(publishing.get(dependency));
      if (!available.some((candidate) => semver.satisfies(candidate, range))) {
        problems.push(
          `${name} ${version}: needs ${dependency}@${range}, which matches no version on npm and none published before it in this release`,
        );
      }
    }
    if (problems.length > 0) {
      errors.push(...problems);
      continue;
    }
    publishing.set(name, version);
    releases.push({ ...release, action: 'publish' });
  }

  return { releases, released, errors };
}

/**
 * Why a published version does not show the publisher this pipeline exists for: npm records a
 * trusted-publishing upload from GitHub Actions as `_npmUser.trustedPublisher.id === 'github'`
 * (shown as "GitHub Actions"), with a SLSA provenance attestation. An upload with a person's
 * token records that person, and has no attestation unless `--provenance` was passed.
 *
 * @param {{ _npmUser?: { name?: string, trustedPublisher?: { id?: string } },
 *   dist?: { attestations?: { provenance?: { predicateType?: string } } } }} manifest the
 *   registry's document for one version (`GET /<name>/<version>`)
 * @returns {string[]} empty when the version was published by GitHub Actions, with provenance
 */
export function publisherProblems(manifest) {
  const problems = [];
  const user = manifest._npmUser;
  if (user?.trustedPublisher?.id !== 'github') {
    problems.push(`published by ${user?.name ?? 'an unknown publisher'}, not by GitHub Actions through trusted publishing`);
  }
  const predicate = manifest.dist?.attestations?.provenance?.predicateType;
  if (typeof predicate !== 'string' || !predicate.startsWith('https://slsa.dev/provenance/')) {
    problems.push('has no provenance attestation');
  }
  return problems;
}
