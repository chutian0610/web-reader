#!/usr/bin/env bash
# Builds skills/web-reader/scripts/web-reader.js: the single classic browser
# script that the skill injects into a page.
#
# The core modules are written as ES modules for Node (tests) and flattened
# here: import lines are dropped and `export ` prefixes are stripped, so all
# modules share one function scope inside the bundle.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/skills/web-reader/scripts/web-reader.js"
mkdir -p "$(dirname "$out")"

flatten() {
  sed -e '/^import .*from .*;$/d' -e 's/^export //' "$1"
}

{
  cat <<'HEADER'
/*
 * web-reader bundle — GENERATED FILE, do not edit.
 * Rebuild with: scripts/build.sh
 *
 * Contains:
 *   Mozilla Readability  (Apache-2.0)  vendor/Readability.js
 *   Turndown             (MIT)         vendor/turndown.js
 *   web-reader core      (MIT)         src/core/
 *   browser entry        (MIT)         src/browser/entry.js
 */
HEADER
  cat "$root/vendor/Readability.js"
  echo
  cat "$root/vendor/Readability-readerable.js"
  echo
  cat "$root/vendor/turndown.js"
  echo
  echo '(function () {'
  echo "'use strict';"
  echo
  printf 'var WEB_READER_RULES = '
  cat "$root/rules/sites.json"
  echo ';'
  echo
  for module in "$root"/src/core/*.js "$root/src/browser/entry.js"; do
    flatten "$module"
    echo
  done
  echo 'installBrowserApi();'
  echo '})();'
  echo
  echo 'window.__webReaderResult;'
} >"$out"

node --check "$out"
echo "built $out ($(wc -c <"$out" | tr -d ' ') bytes)"
