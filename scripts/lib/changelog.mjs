// Reads a package's CHANGELOG.md: the heading of one version, and the notes under it.
//
// A version's notes sit under `## 0.1.0 — Unreleased` while it is built, and the release pull
// request dates them: `## 0.1.0 — 2026-12-01`. check-changelog.mjs refuses a release whose
// heading is not dated; the release workflow uses the notes as the GitHub Release's text.

/** `## <version> — <when>` (the version may be bracketed), or null. */
export function versionHeading(text, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^## \\[?${escaped}\\]? — (.+)$`, 'm').exec(text);
  return match === null ? null : { when: match[1].trim(), end: match.index + match[0].length };
}

/** True for a real calendar day written YYYY-MM-DD: 2026-02-30 parses, as 2026-03-02, and is refused. */
export function isCalendarDate(when) {
  return /^\d{4}-\d{2}-\d{2}$/.test(when) && new Date(`${when}T00:00:00Z`).toISOString().startsWith(when);
}

/** The notes under the version's heading, up to the next `## ` heading, trimmed; null without the heading. */
export function changelogSection(text, version) {
  const heading = versionHeading(text, version);
  if (heading === null) return null;
  const rest = text.slice(heading.end);
  const next = /^## /m.exec(rest);
  return (next === null ? rest : rest.slice(0, next.index)).trim();
}
