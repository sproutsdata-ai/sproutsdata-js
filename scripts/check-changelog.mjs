#!/usr/bin/env node
// Checks that a package's changelog dates the version being released.
//
// A version's notes are written under `## 0.1.0 — Unreleased` while it is built, and the release
// pull request dates them: `## 0.1.0 — 2026-12-01`. A release whose heading is not dated would
// publish notes that say it has not happened, so the release workflow runs this on every version
// it releases. sproutsdata-py's `scripts/check_changelog.py` checks its changelogs the same way.
//
//   node scripts/check-changelog.mjs 0.1.0 packages/sdk/CHANGELOG.md
//
// Exit codes: 0 the version's heading is dated, 1 it is missing or not dated, 2 bad arguments or
// an unreadable file.

import { readFileSync } from 'node:fs';

import { isCalendarDate, versionHeading } from './lib/changelog.mjs';

const [version, changelog] = process.argv.slice(2);

function main() {
  if (version === undefined || changelog === undefined) {
    console.error('usage: node scripts/check-changelog.mjs <version> <CHANGELOG.md>');
    return 2;
  }
  let text;
  try {
    text = readFileSync(changelog, 'utf8');
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const heading = versionHeading(text, version);
  if (heading === null) {
    console.error(`${changelog}: no \`## ${version} — <date>\` heading`);
    return 1;
  }
  if (!isCalendarDate(heading.when)) {
    console.error(`${changelog}: the ${version} heading says '${heading.when}', not a date (YYYY-MM-DD)`);
    return 1;
  }
  console.log(`${changelog}: ${version} is dated`);
  return 0;
}

process.exitCode = main();
