#!/usr/bin/env node
// Works out what a release publishes: for each package, its package.json version, against npm
// and against the repository's tags (the decisions are `planReleases` in lib/release.mjs).
//
//   node scripts/release-plan.mjs
//
// Prints the plan. Under GitHub Actions it also writes the step outputs the release workflow
// reads, and a table to the run's summary:
//   releases  JSON array of { dir, name, version, tag, distTag, action }, in publishing order
//   any       'true' when there is anything to release
//   publish   'true' when anything is to be uploaded to npm
//
// Read-only: it calls the public registry and `git ls-remote`, and changes nothing.
//
// Exit codes: 0 a plan (possibly empty), 1 a version that must not be released as it stands,
// 2 the registry or git could not be read.

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RELEASE_PACKAGES, planReleases } from './lib/release.mjs';
import { publishedVersions } from './lib/registry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Every tag name on the remote: the source of truth, whatever this checkout fetched. */
function remoteTags() {
  const out = execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin'], { cwd: ROOT, encoding: 'utf8' });
  return new Set(
    out
      .split('\n')
      .filter((line) => line.includes('\trefs/tags/'))
      .map((line) => line.split('\trefs/tags/')[1]),
  );
}

async function main() {
  const packages = RELEASE_PACKAGES.map((pkg) => ({
    ...pkg,
    manifest: JSON.parse(readFileSync(join(ROOT, pkg.dir, 'package.json'), 'utf8')),
  }));

  let registry;
  let tags;
  try {
    const names = packages.map((pkg) => pkg.manifest.name);
    const published = await Promise.all(names.map((name) => publishedVersions(name)));
    registry = new Map(names.map((name, index) => [name, published[index]]));
    tags = remoteTags();
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }

  const { releases, released, errors } = planReleases(packages, registry, tags);

  for (const spec of released) console.log(`already released: ${spec}`);
  for (const r of releases) console.log(`${r.action}: ${r.name}@${r.version} (tag ${r.tag}, dist-tag ${r.distTag})`);
  if (releases.length === 0 && errors.length === 0) console.log('nothing to release');
  for (const error of errors) console.error(`error: ${error}`);
  if (errors.length > 0) return 1;

  const { GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  if (GITHUB_OUTPUT) {
    appendFileSync(
      GITHUB_OUTPUT,
      [
        `releases=${JSON.stringify(releases)}`,
        `any=${String(releases.length > 0)}`,
        `publish=${String(releases.some((r) => r.action === 'publish'))}`,
        '',
      ].join('\n'),
    );
  }
  if (GITHUB_STEP_SUMMARY) {
    const rows = releases.map((r) => `| \`${r.name}\` | ${r.version} | ${r.action} | \`${r.tag}\` | ${r.distTag} |`);
    appendFileSync(
      GITHUB_STEP_SUMMARY,
      releases.length === 0
        ? '### Release plan\n\nNothing to release: every package version is on npm and tagged.\n'
        : ['### Release plan', '', '| Package | Version | Action | Tag | dist-tag |', '|---|---|---|---|---|', ...rows, ''].join('\n'),
    );
  }
  return 0;
}

process.exitCode = await main();
