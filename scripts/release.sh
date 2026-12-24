#!/usr/bin/env bash
# Puts the app into publish/wwwroot (as index.html), checks it, and (after a confirm) uploads it to Cloudflare Pages.
#
#   scripts/release.sh                      build, check, deploy to the production branch (asks first)
#   scripts/release.sh --tag 0.2            cut release/v0.2 at HEAD first (v and release/ prefixes optional)
#   scripts/release.sh --push               push the branch and its release tag to origin before deploying
#   scripts/release.sh --build-only         build and check only (upload publish/wwwroot by hand)
#   scripts/release.sh --branch preview     deploy as a preview (any branch other than the production one)
#   scripts/release.sh --project <name>     deploy to another Pages project (default: bacalculator)
#   scripts/release.sh --yes                do not ask before deploying
#   scripts/release.sh --allow-dirty        allow uncommitted changes in the working tree
#   scripts/release.sh --allow-untagged     deploy to production what is not a release/v* tag on main (a test build)
#
# Production (branch main) gets tags only: HEAD must be exactly a release/v* tag on GitHub's main, with nothing uncommitted.
# The whole release in one command, once the work is committed:
#   scripts/release.sh --tag 0.2 --push
# or do the git side by hand and just deploy:
#   git tag release/v0.2 && git push origin main release/v0.2 && scripts/release.sh
#
# Deploying needs, in your shell profile (never in the repo):
#   CLOUDFLARE_API_TOKEN   an API token with only Account → Cloudflare Pages → Edit
#   CLOUDFLARE_ACCOUNT_ID  your Cloudflare account id
# CF_PAGES_PROJECT is deliberately not read: it names another app's project (RelayMessenger's), which this would overwrite.
# Wrangler runs through npx (pinned major version, cached after the first run): no global install.
set -euo pipefail

WRANGLER="wrangler@4"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$ROOT/alcohol_absorption_elimination_simulator.html"
OUT="$ROOT/publish"
WWW="$OUT/wwwroot"

deploy=1 yes=0 allow_dirty=0 allow_untagged=0 push=0
want_tag=""
branch="main"
project="bacalculator"
while [ $# -gt 0 ]; do
  case "$1" in
    --build-only) deploy=0 ;;
    --tag) want_tag="${2:?--tag needs a version, e.g. 0.2}"; shift ;;
    --push) push=1 ;;
    --branch) branch="${2:?--branch needs a name}"; shift ;;
    --project) project="${2:?--project needs a name}"; shift ;;
    --yes) yes=1 ;;
    --allow-dirty) allow_dirty=1 ;;
    --allow-untagged) allow_untagged=1 ;;
    -h|--help) sed -n '2,/^set -euo/{/^set -euo/!p}' "$0"; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done

fail() { echo "FAIL: $*" >&2; exit 1; }
cd "$ROOT"

# Git state: what is being released.
commit="$(git rev-parse --short HEAD)"
git_branch="$(git rev-parse --abbrev-ref HEAD)"
if [ -n "$(git status --porcelain)" ]; then
  [ "$allow_dirty" -eq 1 ] || fail "the working tree has uncommitted changes (commit them, or pass --allow-dirty)"
  dirty=1
else
  dirty=0
fi

# --tag: cut the release tag at HEAD. "0.2", "v0.2" and "release/v0.2" all mean release/v0.2. A tag already at HEAD is
# left alone, so re-running after a failed deploy is harmless; one pointing elsewhere is a mistake worth stopping for.
if [ -n "$want_tag" ]; then
  echo "== Tag"
  [ "$dirty" -eq 0 ] || fail "refusing to tag with uncommitted changes: the tag would not describe what is deployed"
  normalised="${want_tag#release/}"; normalised="${normalised#v}"
  want="release/v$normalised"
  existing="$(git rev-parse -q --verify "refs/tags/$want" 2> /dev/null || true)"
  if [ -n "$existing" ]; then
    [ "$existing" = "$(git rev-parse HEAD)" ] || fail "$want already exists at $(git rev-parse --short "$existing"), not HEAD ($commit)"
    echo "   $want is already at HEAD"
  else
    git tag "$want" || fail "could not create $want"
    echo "   $want created at $commit"
  fi
fi

# Production gets a tag on main only, unless --allow-untagged.
tag="$(git describe --tags --exact-match --match 'release/v*' HEAD 2> /dev/null || true)"

# --push: publish the branch and its tag, so the production check below finds them on GitHub. Git refuses to move a
# tag that already exists on the remote, which is the safety we want: a released version is never quietly repointed.
if [ "$push" -eq 1 ]; then
  echo "== Push"
  git push origin "$git_branch" ${tag:+"$tag"} || fail "could not push $git_branch${tag:+ and $tag} to origin"
  echo "   pushed $git_branch${tag:+ and $tag}"
fi

if [ "$deploy" -eq 1 ] && [ "$branch" = main ] && [ "$allow_untagged" -ne 1 ]; then
  [ -n "$tag" ] || fail "HEAD ($commit) is not a release/v* tag: tag the release (or pass --allow-untagged for a test build)"
  [ "$dirty" -eq 0 ] || fail "a tagged release is built from the tag alone: commit or stash the changes"
  git fetch --quiet origin main || fail "could not fetch main from GitHub"
  git merge-base --is-ancestor HEAD origin/main || fail "$tag is not on GitHub's main: push it first (--push, or git push origin main $tag)"
fi

echo "== Build"
[ -f "$SOURCE" ] || fail "$SOURCE is missing"
rm -rf "$OUT"
mkdir -p "$WWW"
cp "$SOURCE" "$WWW/index.html"

echo "== Check $WWW"
command -v node >/dev/null || fail "node not found (install Node.js 20 or later)"
grep -q '</html>' "$WWW/index.html" || fail "index.html has no closing </html> (cut off?)"
grep -q 'NOT FOR MEDICAL, LEGAL, OR DRIVING DECISIONS' "$WWW/index.html" || fail "index.html has lost the disclaimer"
# A syntax error in an inline script would leave the page up but dead: parse each one (nothing is run).
node -e '
  const html = require("fs").readFileSync(process.argv[1], "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (!scripts.length) { console.error("no inline script found"); process.exit(1); }
  for (const [, code] of scripts) new (require("vm").Script)(code, { filename: "inline script of index.html" });
' "$WWW/index.html" || fail "the inline script of index.html does not parse"

echo "   commit   ${tag:+$tag }$commit on $git_branch$([ "$dirty" -eq 1 ] && echo ' (with uncommitted changes)')"
echo "   folder   $WWW"

[ "$deploy" -eq 1 ] || { echo "Built and checked; not deployed (--build-only)."; exit 0; }

echo "== Deploy"
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || fail "CLOUDFLARE_API_TOKEN is not set"
[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || fail "CLOUDFLARE_ACCOUNT_ID is not set"
command -v npx >/dev/null || fail "npx not found (install Node.js 20 or later)"

if [ "$yes" -ne 1 ]; then
  read -r -p "Deploy ${tag:+$tag }$commit to Cloudflare Pages project '$project', branch '$branch'? [y/N] " answer
  case "$answer" in y|Y|yes) ;; *) echo "Not deployed."; exit 1 ;; esac
fi

npx --yes "$WRANGLER" pages deploy "$WWW" \
  --project-name "$project" \
  --branch "$branch" \
  --commit-hash "$(git rev-parse HEAD)" \
  --commit-message "Release ${tag:+$tag }$commit" \
  --commit-dirty="$([ "$dirty" -eq 1 ] && echo true || echo false)"

echo "Deployed ${tag:+$tag }$commit."
