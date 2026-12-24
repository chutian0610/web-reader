#!/usr/bin/env bash
# Builds scripts/web-reader.js from the vendored libraries and src/extract.js.
#
# The result is a single classic browser script: evaluating it in a page
# extracts the article and returns the result as the script completion value.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/scripts/web-reader.js"

{
  cat <<'HEADER'
/*
 * web-reader bundle — GENERATED FILE, do not edit.
 * Rebuild with: scripts/build.sh
 *
 * Contains:
 *   Mozilla Readability  (Apache-2.0)  vendor/Readability.js
 *   Turndown             (MIT)         vendor/turndown.js
 *   web-reader core      (MIT)         src/extract.js
 */
HEADER
  cat "$root/vendor/Readability.js"
  echo
  cat "$root/vendor/Readability-readerable.js"
  echo
  cat "$root/vendor/turndown.js"
  echo
  cat "$root/src/extract.js"
} >"$out"

echo "built $out ($(wc -c <"$out" | tr -d ' ') bytes)"
