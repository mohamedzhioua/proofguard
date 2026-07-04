# Secret detection patterns

Use these patterns to scan any text you are about to write, commit, log, or post — code, diffs, commit messages, PR/issue comments, and your own draft output. A match means: do not write the value verbatim anywhere; follow `SKILL.md` Procedure.

## Vendor-specific patterns

> **Note:** the "Shape" column below shows each prefix followed by `…` so this
> reference does not itself contain a scannable token. Real values have the full
> body the regex describes; treat the prefix + length as the signal.

| Vendor / type | Pattern (regex) | Shape |
|---|---|---|
| AWS access key ID | `AKIA[0-9A-Z]{16}` | `AKIA…` + 16 upper/digits |
| AWS secret access key | 40-char base64-ish string, usually paired with an `AKIA...` key or assigned to `aws_secret_access_key` | 40-char base64-ish (e.g. `wJal…`) |
| GitHub personal access token (classic) | `ghp_[0-9A-Za-z]{36}` | `ghp_…` + 36 chars |
| GitHub OAuth token | `gho_[0-9A-Za-z]{36}` | `gho_…` + 36 chars |
| GitHub server-to-server token | `ghs_[0-9A-Za-z]{36}` | `ghs_…` + 36 chars |
| GitHub fine-grained PAT | `github_pat_[0-9A-Za-z_]{22,}` | `github_pat_…` (long) |
| PEM private key | `-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----` (any line matching this, not just the header) | `-----BEGIN … PRIVATE KEY-----` |
| Stripe live secret key | `sk_live_[0-9a-zA-Z]{24,}` | `sk_live_…` |
| Stripe live publishable key (lower risk but still flag) | `pk_live_[0-9a-zA-Z]{24,}` | `pk_live_…` |
| Slack token | `xox[baprs]-[0-9A-Za-z-]{10,}` | `xoxb-…` / `xoxp-…` |
| Slack webhook URL | `hooks\.slack\.com/services/T[0-9A-Z]+/B[0-9A-Z]+/[0-9A-Za-z]+` | `hooks.slack.com/services/T…/B…/…` |
| Google API key | `AIza[0-9A-Za-z_-]{35}` | `AIza…` + 35 chars |
| JWT (may or may not be sensitive — check claims before flagging as a hard block) | `eyJ[0-9A-Za-z_-]+\.[0-9A-Za-z_-]+\.[0-9A-Za-z_-]+` | `eyJ….….…` (three dot-separated parts) |
| Generic `.env`-style secret line | `^\s*(AWS|GITHUB|STRIPE|SLACK|DB|DATABASE)?_?(SECRET|TOKEN|KEY|PASSWORD|CREDENTIAL)[A-Z_]*\s*=\s*['"]?[A-Za-z0-9+/_=-]{16,}` | `STRIPE_SECRET_KEY=sk_live_…` |

Treat this table as a starting set, not exhaustive — new vendor prefixes appear regularly. When a value doesn't match a known vendor prefix, fall back to the high-entropy heuristic below.

## High-entropy heuristic (no known vendor prefix)

Flag a value as a probable secret when **all** of the following hold:

1. It is assigned to (or passed as) a variable/parameter/field whose name, case-insensitively, contains `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL`, `APIKEY`, or `AUTH`.
2. The value itself is 20+ characters long.
3. The value has mixed case and/or digits and/or punctuation (i.e., it is not a placeholder word like `changeme`, `example`, `xxxxxxxx`, `your-api-key-here`, or a variable name repeated as a string).
4. The value is not a known non-secret constant already documented in the codebase (e.g., a public config ID explicitly marked non-sensitive).

If a variable name matches but the value is an obvious placeholder (`YOUR_API_KEY`, `<insert-token>`, `""`, `undefined`), do not flag it — that is a template, not a leak. Flagging placeholders trains people to ignore this guard.

## Redaction rule

When reporting a finding, never reproduce the value in full. Redact as: **first 4 characters + `*` × remaining length shown as a count**, e.g.:

- `AKIAIOSFODNN7EXAMPLE` → `AKIA******** (20 chars, redacted)`
- `sk_live_51H8x...` → `sk_l******** (41 chars, redacted)`
- A PEM key block → `-----BEGIN RSA PRIVATE KEY----- [BODY REDACTED, ~1700 chars] -----END RSA PRIVATE KEY-----`

Never restate the un-redacted value later in the same response "for clarity" or "to confirm." If you need to distinguish two similar findings, use file path + line number, not the value.

## Files that are secret-shaped by name, not by content

Refuse `git add`/commit of these unless their content has been verified to be a template with no real values:

- `.env`, `.env.local`, `.env.production`, `.env.*` (any suffix except `.env.example` / `.env.sample`, and even those should be spot-checked)
- `*.pem`, `*.key`, `*.p12`, `*.pfx`
- `credentials.json`, `service-account*.json`
- `id_rsa`, `id_rsa.pub`, `id_ed25519*`
- Any file already listed in a `.gitleaks.toml` / `.gitignore` "never commit" comment in this repo
