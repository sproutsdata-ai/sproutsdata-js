// Reads the public npm registry over HTTP. `npm view` flattens `_npmUser` to "name <email>"
// and drops `trustedPublisher`, which check-published.mjs needs, so the release scripts read
// the registry's JSON themselves.

const REGISTRY = 'https://registry.npmjs.org';

/** A scoped name keeps its `@` and escapes its `/`: `@scope%2Fname`. */
function packageUrl(name) {
  return `${REGISTRY}/${name.replace('/', '%2F')}`;
}

/** The parsed body, null on 404, an error on any other failure. */
async function getJson(url, accept) {
  const response = await fetch(url, { headers: { accept }, cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GET ${url}: HTTP ${String(response.status)}`);
  return response.json();
}

/**
 * Every version npm holds of a package and its `latest` dist-tag; none for a package npm does
 * not have. Uses the abbreviated document `npm install` reads.
 *
 * @returns {Promise<import('./release.mjs').Published>}
 */
export async function publishedVersions(name) {
  const doc = await getJson(packageUrl(name), 'application/vnd.npm.install-v1+json');
  if (doc === null) return { versions: [], latest: null };
  return { versions: Object.keys(doc.versions ?? {}), latest: doc['dist-tags']?.latest ?? null };
}

/** The registry's full document for one version (publisher, attestations), or null when npm has no such version. */
export async function versionDocument(name, version) {
  return getJson(`${packageUrl(name)}/${encodeURIComponent(version)}`, 'application/json');
}
