import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { changelogSection, isCalendarDate, versionHeading } from '../lib/changelog.mjs';

const CHANGELOG = `# Changelog

## 0.3.0 — Unreleased

- Next.

## 0.2.0 — 2026-12-15

Priced in dollars.

### Added

- \`client.balance\`.

## [0.1.0] — 2026-12-01

- First.
`;

describe('versionHeading', () => {
  it('reads what the heading says after the dash', () => {
    assert.equal(versionHeading(CHANGELOG, '0.2.0')?.when, '2026-12-15');
    assert.equal(versionHeading(CHANGELOG, '0.3.0')?.when, 'Unreleased');
  });

  it('accepts a bracketed version', () => {
    assert.equal(versionHeading(CHANGELOG, '0.1.0')?.when, '2026-12-01');
  });

  it('matches the version exactly, dots included', () => {
    assert.equal(versionHeading(CHANGELOG, '0.2'), null);
    assert.equal(versionHeading(CHANGELOG, '0x2x0'), null);
  });
});

describe('isCalendarDate', () => {
  it('accepts a real day', () => {
    assert.equal(isCalendarDate('2026-12-15'), true);
  });

  it('refuses a day that does not exist, and anything else', () => {
    assert.equal(isCalendarDate('2026-02-30'), false);
    assert.equal(isCalendarDate('Unreleased'), false);
    assert.equal(isCalendarDate('2026-12-15 (late)'), false);
  });
});

describe('changelogSection', () => {
  it('returns the notes up to the next version, subsections included', () => {
    assert.equal(changelogSection(CHANGELOG, '0.2.0'), 'Priced in dollars.\n\n### Added\n\n- `client.balance`.');
  });

  it('returns the first and the last sections', () => {
    assert.equal(changelogSection(CHANGELOG, '0.3.0'), '- Next.');
    assert.equal(changelogSection(CHANGELOG, '0.1.0'), '- First.');
  });

  it('returns null without the heading', () => {
    assert.equal(changelogSection(CHANGELOG, '9.9.9'), null);
  });
});
