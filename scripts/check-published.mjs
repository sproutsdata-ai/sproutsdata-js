#!/usr/bin/env node
// Checks that npm records each version as published by GitHub Actions through trusted
// publishing, with a provenance attestation: the point of the release workflow. A version
// uploaded with a person's token passes `npm publish` but fails here.
//
//   node scripts/check-published.mjs sproutsdata@0.2.0 @sproutsdata.ai/langchain@0.2.0
//
// npm processes an upload asynchronously, so a version that is missing or not yet complete is
// asked again, every 15 seconds for up to 5 minutes (CHECK_PUBLISHED_TIMEOUT_S overrides).
//
// Exit codes: 0 every version checks out, 1 one does not (or never appeared), 2 bad arguments
// or a registry failure.

import { setTimeout as sleep } from 'node:timers/promises';

import { publisherProblems } from './lib/release.mjs';
import { versionDocument } from './lib/registry.mjs';

const INTERVAL_MS = 15_000;
const TIMEOUT_MS = Number(process.env.CHECK_PUBLISHED_TIMEOUT_S ?? 300) * 1000;

/** `name@version`, the name possibly scoped (`@scope/name@1.2.3`), or null. */
function parseSpec(spec) {
  const at = spec.lastIndexOf('@');
  if (at <= 0) return null;
  return { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

/** The problems with one version once it settles, or when time runs out. */
async function check({ name, version }) {
  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    const doc = await versionDocument(name, version);
    const problems = doc === null ? [`npm has no ${version}`] : publisherProblems(doc);
    if (problems.length === 0 || Date.now() + INTERVAL_MS > deadline) return problems;
    await sleep(INTERVAL_MS);
  }
}

async function main() {
  const specs = process.argv.slice(2);
  const parsed = specs.map(parseSpec);
  if (specs.length === 0 || parsed.includes(null)) {
    console.error('usage: node scripts/check-published.mjs <name@version>...');
    return 2;
  }
  let failed = false;
  try {
    for (const [index, target] of parsed.entries()) {
      const problems = await check(target);
      if (problems.length === 0) {
        console.log(`${specs[index]}: published by GitHub Actions, with provenance`);
      } else {
        failed = true;
        for (const problem of problems) console.error(`${specs[index]}: ${problem}`);
      }
    }
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  return failed ? 1 : 0;
}

process.exitCode = await main();
