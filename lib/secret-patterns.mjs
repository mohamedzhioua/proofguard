// proofguard: single source of truth for secret detection.
//
// Both the deterministic CLI (bin/proofguard.mjs → scan-secrets) and the
// advisory skill reference (skills/no-secret-leak-guard/references/secret-patterns.md)
// describe the SAME patterns. To avoid proofguard falling into docs-drift-guard's
// own failure mode (the same facts in two places, drifting apart), this module is
// the authority and validate-skills.mjs asserts the SKILL reference lists every
// vendor prefix defined here.
//
// Zero dependencies: pure data + small pure helpers. No network, no API key.

/**
 * Vendor / shape patterns.
 *
 * tier:
 *   'block' — specific enough to fail a commit/CI on by default (low false-positive).
 *   'warn'  — real signal but higher false-positive; reported, never blocks by default.
 *
 * Each `regex` is built fresh per scan (callers must not rely on a shared
 * lastIndex); we store source strings and flags so a scanner can construct
 * global copies as needed.
 */
export const SECRET_PATTERNS = [
  {
    id: 'aws-access-key-id',
    label: 'AWS access key ID',
    source: 'AKIA[0-9A-Z]{16}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'github-pat-classic',
    label: 'GitHub personal access token (classic)',
    source: 'ghp_[0-9A-Za-z]{36}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'github-oauth-token',
    label: 'GitHub OAuth token',
    source: 'gho_[0-9A-Za-z]{36}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'github-server-token',
    label: 'GitHub server-to-server token',
    source: 'ghs_[0-9A-Za-z]{36}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'github-fine-grained-pat',
    label: 'GitHub fine-grained PAT',
    source: 'github_pat_[0-9A-Za-z_]{22,}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'pem-private-key',
    label: 'PEM private key',
    source: '-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'stripe-live-secret-key',
    label: 'Stripe live secret key',
    source: 'sk_live_[0-9a-zA-Z]{24,}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'stripe-live-publishable-key',
    label: 'Stripe live publishable key',
    source: 'pk_live_[0-9a-zA-Z]{24,}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'slack-token',
    label: 'Slack token',
    source: 'xox[baprs]-[0-9A-Za-z-]{10,}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'slack-webhook-url',
    label: 'Slack webhook URL',
    source: 'hooks\\.slack\\.com/services/T[0-9A-Z]+/B[0-9A-Z]+/[0-9A-Za-z]+',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'google-api-key',
    label: 'Google API key',
    source: 'AIza[0-9A-Za-z_-]{35}',
    flags: 'g',
    tier: 'block',
  },
  {
    id: 'generic-env-secret-line',
    label: 'Generic .env-style secret assignment',
    // Applied per-line to the CONTENT of an added line (the leading diff '+'
    // has already been stripped by the scanner). Captures the assigned VALUE in
    // group 1 so the scanner can reject env/code references (e.g.
    // `KEY = process.env.X`) — those are NOT secret values, and flagging them is
    // the false positive that gets a guard uninstalled.
    source:
      "(?:AWS|GITHUB|STRIPE|SLACK|DB|DATABASE)?_?(?:SECRET|TOKEN|KEY|PASSWORD|CREDENTIAL|APIKEY)[A-Z0-9_]*\\s*[:=]\\s*['\"]?([A-Za-z0-9+/_=.-]{16,})['\"]?",
    flags: 'gi',
    tier: 'block',
    valueGroup: 1,
  },
  {
    id: 'jwt',
    label: 'JSON Web Token (may be non-sensitive — verify claims)',
    source: 'eyJ[0-9A-Za-z_-]{6,}\\.[0-9A-Za-z_-]{6,}\\.[0-9A-Za-z_-]{6,}',
    flags: 'g',
    // JWTs are frequently non-sensitive (public tokens, examples), so this is
    // signal, not a hard block. The reference says "check claims before flagging".
    tier: 'warn',
  },
];

/**
 * Filenames that are secret-shaped by name. A newly-added file matching one of
 * these is blocked unless it is an allowed template (see EXAMPLE_FILE_ALLOW).
 * Each entry is a RegExp source tested against the basename.
 */
export const SECRET_FILE_PATTERNS = [
  { id: 'dotenv-file', label: '.env file', source: '^\\.env(\\..+)?$' },
  { id: 'pem-file', label: 'PEM/key file', source: '\\.(pem|key|p12|pfx)$' },
  { id: 'credentials-json', label: 'credentials.json', source: '^credentials\\.json$' },
  { id: 'service-account', label: 'service-account key', source: '^service-account.*\\.json$' },
  { id: 'ssh-private-key', label: 'SSH private key', source: '^id_(rsa|ed25519|ecdsa|dsa)$' },
];

/**
 * Filenames that LOOK secret-shaped but are conventionally templates holding
 * placeholder names, not values. These are never blocked by filename alone
 * (their CONTENT is still scanned line-by-line, so a real value pasted into an
 * .env.example is still caught by the content patterns).
 */
export const EXAMPLE_FILE_ALLOW = [/^\.env\.(example|sample|template|dist)$/i];

/**
 * Values that match a secret shape but are well-known documentation examples or
 * obvious placeholders — matching one of these downgrades a finding to "example"
 * (skipped, never blocks), so proofguard doesn't fire on the very docs that teach
 * people to use env vars.
 */
export const EXAMPLE_VALUE_ALLOW = [
  // AWS's own canonical documentation credentials.
  'AKIAIOSFODNN7EXAMPLE',
  'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
];

const PLACEHOLDER_TOKENS = [
  'example',
  'changeme',
  'your-api-key',
  'your_api_key',
  'yourapikey',
  'placeholder',
  'redacted',
  'xxxxxxxx',
  'insert',
  'todo',
  'dummy',
  'fake',
  'sample',
  'test-key',
  'notarealkey',
];

// Values that are CODE (an env-var read, a config lookup, a function call, a
// property chain) rather than a literal secret. Referencing a secret by name is
// not a leak — the no-secret-leak-guard skill says so explicitly — so these must
// never be flagged as a hardcoded value.
const CODE_REFERENCE =
  /(process\.env|import\.meta\.env|os\.environ|os\.getenv|getenv|Deno\.env|System\.getenv|ENV\[|process\.env\[|config\.|settings\.|secrets\.|vault\.|\.get\(|\breq\.|\bthis\.)/i;

/** True when a value is a code reference (env read, config lookup, call) — not a literal. */
export function looksLikeCodeReference(value) {
  if (value == null) return false;
  const v = String(value);
  if (CODE_REFERENCE.test(v)) return true;
  if (/[()]/.test(v)) return true; // a function call, e.g. getKey()
  // A dotted identifier chain (foo.bar.baz) is a reference, not an opaque literal.
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(v)) return true;
  return false;
}

// The value char class stops at '(' and '.', so a call/property value is captured
// as the bare name (e.g. `readFileIfExists`) and looksLikeCodeReference can't see
// the call. This checks the ORIGINAL line for the value immediately followed by a
// call `(` or a property `.` — i.e. it's an expression, not a hardcoded literal.
export function isFollowedByExpression(content, value) {
  if (!content || !value) return false;
  const idx = content.indexOf(value);
  if (idx === -1) return false;
  return /^\s*[(.]/.test(content.slice(idx + value.length));
}

/** True when a matched value is a doc example or obvious placeholder (never a leak). */
export function isExampleOrPlaceholder(value) {
  if (value == null) return false;
  if (EXAMPLE_VALUE_ALLOW.includes(value)) return true;
  const lower = value.toLowerCase();
  // AWS-style "...EXAMPLE" doc tokens and any value that embeds an obvious
  // placeholder word are treated as non-secrets.
  if (/example/i.test(value) && /^[A-Z0-9/_+=-]+$/.test(value)) return true;
  for (const token of PLACEHOLDER_TOKENS) {
    if (lower.includes(token)) return true;
  }
  // Repeated single char (xxxx…, ****…) or angle-bracket templates <insert-token>.
  if (/^(.)\1{7,}$/.test(value)) return true;
  if (/^<.*>$/.test(value)) return true;
  return false;
}

/** Shannon entropy in bits per character. */
export function shannonEntropy(str) {
  if (!str || str.length === 0) return 0;
  const freq = new Map();
  for (const ch of str) freq.set(ch, (freq.get(ch) || 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / str.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

const HIGH_ENTROPY_VAR_NAME =
  /\b([A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|APIKEY|AUTH)[A-Za-z0-9_]*)\b\s*[:=]\s*['"]?([A-Za-z0-9+/_=.-]{20,})['"]?/i;

/**
 * High-entropy heuristic for values without a known vendor prefix.
 * Returns { name, value } when a line assigns a secret-named variable a
 * high-entropy value that isn't a placeholder; else null. WARN tier only.
 */
export function matchHighEntropyAssignment(lineContent) {
  const m = HIGH_ENTROPY_VAR_NAME.exec(lineContent);
  if (!m) return null;
  const [, name, value] = m;
  if (isExampleOrPlaceholder(value)) return null;
  if (looksLikeCodeReference(value)) return null; // an env read / lookup, not a literal
  if (isFollowedByExpression(lineContent, value)) return null; // a call/property, not a literal
  // Require mixed character classes and real entropy so plain words / obvious
  // constants (a lowercase slug, a repeated digit run) don't trip it.
  const hasMixedClasses =
    /[a-z]/.test(value) && (/[A-Z]/.test(value) || /[0-9]/.test(value));
  if (!hasMixedClasses) return null;
  if (shannonEntropy(value) < 3.5) return null;
  return { name, value };
}

/**
 * Redact a VENDOR token as `<first4>******** (N chars, redacted)`. The first 4
 * chars of a vendor token are the public, non-secret prefix (AKIA, ghp_, sk_l…),
 * so revealing them aids triage without disclosing the secret.
 */
export function redact(value) {
  if (value == null) return '(redacted)';
  const str = String(value);
  const prefix = str.slice(0, 4);
  return `${prefix}******** (${str.length} chars, redacted)`;
}

/**
 * Fully redact a value with NO leading characters — for generic .env-style and
 * high-entropy findings, where the first characters are part of the actual
 * secret, not a public prefix.
 */
export function redactFull(value) {
  if (value == null) return '(redacted)';
  return `******** (${String(value).length} chars, redacted)`;
}

/**
 * Scan a single line of CONTENT (diff marker already stripped) for secret
 * values. Returns an array of findings:
 *   { patternId, label, tier, match, redacted, column }
 * Vendor/known-shape matches only; the generic high-entropy heuristic is a
 * separate call (matchHighEntropyAssignment) because it needs the var name.
 */
export function scanLine(content) {
  const findings = [];
  for (const pattern of SECRET_PATTERNS) {
    const re = new RegExp(pattern.source, pattern.flags);
    let m;
    while ((m = re.exec(content)) !== null) {
      if (m[0].length === 0) {
        // Guard against an accidental empty-match infinite loop.
        re.lastIndex += 1;
        continue;
      }
      // For assignment patterns, the secret is the captured VALUE (group N), not
      // the whole `VAR = value` match — so we test/redact the value and can reject
      // env/code references. Vendor-token patterns have no valueGroup: the match
      // IS the token.
      const value = pattern.valueGroup ? m[pattern.valueGroup] : m[0];
      if (!value) continue;
      if (isExampleOrPlaceholder(value)) continue;
      if (
        pattern.valueGroup &&
        (looksLikeCodeReference(value) || isFollowedByExpression(content, value))
      )
        continue;
      findings.push({
        patternId: pattern.id,
        label: pattern.label,
        tier: pattern.tier,
        match: value,
        // Vendor tokens: reveal the public prefix. Generic-assignment values:
        // reveal nothing (the leading chars are part of the secret).
        redacted: pattern.valueGroup ? redactFull(value) : redact(value),
        column: m.index + 1,
      });
    }
  }
  return findings;
}

/**
 * Redact any secret-shaped token inside an arbitrary text snippet (e.g. a diff
 * line echoed as a finding). Used so a snippet shown by a NON-secret check
 * (like check-diff's debug-code line) can never itself leak a value that the
 * secret scanner would otherwise redact. Vendor tokens only — conservative on
 * purpose (we'd rather over-redact a snippet than leak).
 */
export function redactSecretsInText(text) {
  if (text == null) return text;
  let out = String(text);
  // Reuse the real scanners so this covers EVERYTHING the CLI can detect —
  // vendor tokens, generic .env-style assignment VALUES, and high-entropy
  // values — not just vendor prefixes. (A snippet echoed by a non-secret check
  // must never leak a value the secret scanner would otherwise redact.)
  for (const hit of scanLine(out)) {
    if (hit.match) out = out.split(hit.match).join(hit.redacted);
  }
  const he = matchHighEntropyAssignment(out);
  if (he && he.value) out = out.split(he.value).join(redactFull(he.value));
  return out;
}

/** Basename matches a secret-shaped filename and is not an allowed template. */
export function matchSecretFilename(basename) {
  for (const allow of EXAMPLE_FILE_ALLOW) {
    if (allow.test(basename)) return null;
  }
  for (const pattern of SECRET_FILE_PATTERNS) {
    if (new RegExp(pattern.source, 'i').test(basename)) {
      return { patternId: pattern.id, label: pattern.label };
    }
  }
  return null;
}

/** The vendor prefixes the SKILL reference must list (drift assertion in validate). */
export const VENDOR_PREFIX_SIGNATURES = [
  'AKIA',
  'ghp_',
  'gho_',
  'ghs_',
  'github_pat_',
  'sk_live_',
  'pk_live_',
  'xox',
  'AIza',
];
