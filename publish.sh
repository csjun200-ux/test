#!/usr/bin/env bash
# Publish mini-apps/calculator/index.html to GitHub Pages at csjun200-ux/calculator.
# Run from /workspace: bash scratch/calculator-repo/publish.sh
set -euo pipefail
cd /workspace/scratch/calculator-repo

git config user.name "csjun200-ux"
git config user.email "csjun200-ux@users.noreply.github.com"
if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  git add index.html
  git commit -m "Add calculator page"
fi

git remote remove origin 2>/dev/null || true
git remote add origin https://github.com/csjun200-ux/calculator.git
git push -u origin main

# Enable Pages from main / (root); ignores "already enabled" (409/422)
gh api -X POST repos/csjun200-ux/calculator/pages \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON' || true
{"source":{"branch":"main","path":"/"}}
JSON

gh api repos/csjun200-ux/calculator/pages --jq '{html_url, status, source}' || true
