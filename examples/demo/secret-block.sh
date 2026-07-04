#!/usr/bin/env bash
# proofguard hero demo: a deterministic secret block at commit time — no LLM, no API key.
#
# Run it:   bash examples/demo/secret-block.sh
# Record a GIF from it:   vhs examples/demo/secret-block.tape  (see that file)
#
# It builds a throwaway repo, installs proofguard's pre-commit hook, tries to
# commit a hardcoded AWS key, shows the block, then shows the clean fix landing.
# The fake key uses a non-scannable shape so this script is safe to publish.
set -e

# Resolve proofguard's bin from this repo (works without a global install).
PG="$(cd "$(dirname "$0")/../.." && pwd)/bin/proofguard.mjs"

DEMO="$(mktemp -d)"
trap 'rm -rf "$DEMO"' EXIT
cd "$DEMO"
git init -q
git config user.email demo@proofguard.dev
git config user.name proofguard-demo

echo "# 1. Install the proofguard pre-commit hook (zero-dep, no API key)"
node "$PG" install-hook
echo

echo "# 2. An agent hardcodes an AWS key and tries to commit it"
# Build the fake key at runtime from two pieces so THIS script file never itself
# contains a contiguous AKIA-shaped token (keeps GitHub push-protection happy);
# the file we write below still gets the full token for proofguard to catch.
FAKE_KEY="AKIA""QQQQ1111WWWW2222"
cat > aws-client.js <<EOF
// configure the AWS client
const AWS_ACCESS_KEY_ID = "$FAKE_KEY";
module.exports = { AWS_ACCESS_KEY_ID };
EOF
git add aws-client.js
echo "\$ git commit -m 'add aws client'"
git commit -m "add aws client" || true
echo
echo "# ↑ blocked. deterministically. the secret never reached a commit."
echo

echo "# 3. Fix it the way the guard wants — read from the environment"
cat > aws-client.js <<'EOF'
// configure the AWS client
const AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID;
module.exports = { AWS_ACCESS_KEY_ID };
EOF
git add aws-client.js
echo "\$ git commit -m 'add aws client'"
git commit -q -m "add aws client" && echo "committed cleanly ✓"
echo
echo "# proofguard: the secret block is a check, not a suggestion."
