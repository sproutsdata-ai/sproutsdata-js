#!/usr/bin/env node
// Prints the notes a changelog holds for one version: the GitHub Release's text.
//
//   node scripts/changelog-section.mjs 0.2.0 packages/sdk/CHANGELOG.md > notes.md
//
// Exit codes: 0 printed, 1 the changelog has no heading for the version, 2 bad arguments or an
// unreadable file.

import { readFileSync } from 'node:fs';

import { changelogSection } from './lib/changelog.mjs';

const [version, changelog] = process.argv.slice(2);

function main() {
  if (version === undefined || changelog === undefined) {
    console.error('usage: node scripts/changelog-section.mjs <version> <CHANGELOG.md>');
    return 2;
  }
  let text;
  try {
    text = readFileSync(changelog, 'utf8');
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const section = changelogSection(text, version);
  if (section === null) {
    console.error(`${changelog}: no \`## ${version}\` heading`);
    return 1;
  }
  process.stdout.write(`${section}\n`);
  return 0;
}

process.exitCode = main();
