// proofguard: dependency existence checking for check-deps (guard: dep-verify-guard).
//
// Enumerates dependencies ADDED in the change (from the diff's added lines) and
// verifies each against the real public registry using Node 18's global fetch —
// unauthenticated, NO API key. Network is optional: any failure/timeout degrades
// to "skip" (fail-open), never a false "missing". Registry base URLs are
// env-overridable (private mirrors / hermetic tests).

// Base URL is resolved PER CALL (not at module load) so an env override set
// programmatically or by the invoking process always takes effect.
const REGISTRIES = {
  npm: {
    envVar: 'PROOFGUARD_NPM_REGISTRY',
    defaultBase: 'https://registry.npmjs.org/',
    url: (base, name) => base.replace(/\/?$/, '/') + encodeURIComponent(name),
  },
  pypi: {
    envVar: 'PROOFGUARD_PYPI_REGISTRY',
    defaultBase: 'https://pypi.org/pypi/',
    url: (base, name) => base.replace(/\/?$/, '/') + encodeURIComponent(name) + '/json',
  },
  crates: {
    envVar: 'PROOFGUARD_CRATES_REGISTRY',
    defaultBase: 'https://crates.io/api/v1/crates/',
    url: (base, name) => base.replace(/\/?$/, '/') + encodeURIComponent(name),
  },
};

const MANIFEST_ECOSYSTEM = [
  { test: (f) => /(^|\/)package\.json$/.test(f), ecosystem: 'npm' },
  { test: (f) => /(^|\/)requirements[^/]*\.txt$/.test(f), ecosystem: 'pypi' },
  { test: (f) => /(^|\/)Cargo\.toml$/.test(f), ecosystem: 'crates' },
];

function ecosystemFor(file) {
  return MANIFEST_ECOSYSTEM.find((m) => m.test(file))?.ecosystem || null;
}

// A package.json dep line: "name": "<version-ish>". The value must start with a
// version-range char so ordinary string fields ("name":"my-app") aren't treated
// as dependencies.
const NPM_DEP = /"([@A-Za-z0-9][\w./@-]*)"\s*:\s*"([\d~^><=*][^"]*)"/;
// requirements.txt: name[extras][==,>=,~=,<,>,!=]version  OR bare name.
const PY_DEP = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?:==|>=|<=|~=|!=|<|>|$)/;
// Cargo.toml: name = "x.y.z"  OR  name = { version = "…" }
const CARGO_DEP = /^\s*([A-Za-z0-9][A-Za-z0-9_-]*)\s*=\s*[{"]/;

/**
 * Extract dependencies introduced on added lines, deduped.
 * addedLines: [{ file, line, content }]. Returns [{ name, ecosystem, file, line }].
 */
export function extractNewDeps(addedLines) {
  const seen = new Set();
  const out = [];
  for (const { file, line, content } of addedLines) {
    const ecosystem = ecosystemFor(file);
    if (!ecosystem) continue;
    let name = null;
    if (ecosystem === 'npm') {
      const m = NPM_DEP.exec(content);
      if (m) name = m[1];
    } else if (ecosystem === 'pypi') {
      const t = content.trim();
      if (!t || t.startsWith('#') || t.startsWith('-')) continue; // comment / pip flag
      const m = PY_DEP.exec(content);
      if (m) name = m[1];
    } else if (ecosystem === 'crates') {
      const t = content.trim();
      if (t.startsWith('[') || t.startsWith('#')) continue; // section header / comment
      const m = CARGO_DEP.exec(content);
      if (m && m[1] !== 'version') name = m[1];
    }
    if (!name) continue;
    const key = `${ecosystem}:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, ecosystem, file, line });
  }
  return out;
}

// Bound the fan-out so a hostile manifest adding tens of thousands of unique
// dependency names can't fire an unbounded burst of concurrent requests from a
// CI runner (availability/abuse guard). Cap total deps checked per run and run
// them in small concurrency batches.
export const MAX_DEPS_PER_RUN = 200;
const CONCURRENCY = 8;

/**
 * Check a list of deps with bounded concurrency + a hard per-run cap.
 * Returns { results: [{ d, status }], skippedForCap } — skippedForCap>0 means the
 * manifest exceeded MAX_DEPS_PER_RUN and the remainder was not checked (fail-open).
 */
export async function checkDepsBatch(deps, opts = {}) {
  const capped = deps.slice(0, MAX_DEPS_PER_RUN);
  const skippedForCap = deps.length - capped.length;
  const results = [];
  for (let i = 0; i < capped.length; i += CONCURRENCY) {
    const batch = capped.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      batch.map((d) => checkRegistry(d.name, d.ecosystem, opts).then((status) => ({ d, status })))
    );
    results.push(...settled);
  }
  return { results, skippedForCap };
}

/**
 * Check one package against its registry.
 * Returns 'exists' | 'missing' | 'skip' (skip = could not verify → fail-open).
 */
export async function checkRegistry(name, ecosystem, { timeoutMs = 6000 } = {}) {
  const reg = REGISTRIES[ecosystem];
  if (!reg) return 'skip';
  if (typeof fetch !== 'function') return 'skip';
  const base = process.env[reg.envVar] || reg.defaultBase;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(reg.url(base, name), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        // crates.io returns 403 for requests with no User-Agent; npm/PyPI don't
        // require it but it's good citizenship. Without this, crates checks would
        // always 403 → skip (silently never verify).
        'user-agent': 'proofguard (+https://github.com/mohamedzhioua/proofguard)',
      },
      // 'follow': the base host is a fixed, trusted registry (or an operator-set
      // mirror — a documented trust boundary); PyPI/others legitimately redirect
      // on case normalization, so following keeps real packages verifiable.
      redirect: 'follow',
    });
    if (res.status === 404) return 'missing';
    if (res.status >= 200 && res.status < 300) return 'exists';
    return 'skip'; // 3xx-left-unfollowed / 429 / 5xx / etc — can't conclude; fail-open
  } catch {
    return 'skip'; // network error / timeout / offline
  } finally {
    clearTimeout(timer);
  }
}
