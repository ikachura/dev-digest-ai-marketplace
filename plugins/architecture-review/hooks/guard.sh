#!/bin/sh
# PreToolUse guard for ONE agent of this plugin.
# Usage (from hooks.json): sh guard.sh <script.mjs> <profile> <full agent name>
#
# Plugin hooks run for every session and every agent, so this wrapper first looks who is calling.
# Anyone but the guarded agent passes at once: exit 0, no output, Node is not started.
# For the guarded agent it fails closed: no Node, a crash or an unexpected exit code blocks (exit 2).
# The .mjs script parses the input and has the last word about the caller.
#
# architecture-review and sdd-engineering hold byte-identical copies of this file and of
# readonly-bash.mjs, because a plugin cannot read files of another plugin. Change both together.

# Where to look when `node` is not on PATH (separated by ":"; of several matches the newest version is used).
NODE_CANDIDATES="${HOME:-}/.nvm/versions/node/v*/bin/node:/opt/homebrew/bin/node:/usr/local/bin/node:${HOME:-}/.volta/bin/node"

script=$1
profile=$2
agent=$3
input=$(cat)

# In JSON a quote inside a string is escaped, so text in a command or a file cannot form this pair.
printf '%s' "$input" | tr '\n\r' '  ' |
  LC_ALL=C grep -Eq "\"agent_type\"[[:space:]]*:[[:space:]]*\"$agent\"" || exit 0

case $script in
  spec-write.mjs) label=spec-write-guard ;;
  *) label=${script%.mjs} ;;
esac

block() {
  printf '%s: blocked: %s\n' "$label" "$1" >&2
  exit 2
}

# A shim of a version manager can exist and still not start, so each candidate is tried.
works() {
  [ -f "$1" ] && [ -x "$1" ] &&
    NODE_OPTIONS='' "$1" -e 'process.exit(parseInt(process.versions.node, 10) >= 18 ? 0 : 1)' >/dev/null 2>&1 </dev/null
}

# .../v24.22.2/bin/node -> 24022002
version_key() {
  v=${1%/bin/node}
  v=${v##*/v}
  case $v in *.*.*) ;; *) echo 0; return ;; esac
  major=${v%%.*}; v=${v#*.}
  minor=${v%%.*}; patch=${v#*.}
  patch=${patch%%[!0-9]*}
  case "$major$minor" in *[!0-9]*) echo 0; return ;; esac
  echo $((major * 1000000 + minor * 1000 + ${patch:-0}))
}

newest() {
  best='' best_key=-1
  for file in "$@"; do
    [ -x "$file" ] || continue
    key=$(version_key "$file")
    if [ "$key" -gt "$best_key" ]; then best=$file best_key=$key; fi
  done
  printf '%s' "$best"
}

find_node() {
  found=$(command -v node 2>/dev/null)
  case $found in
    /*) if works "$found"; then printf '%s' "$found"; return 0; fi ;;
  esac
  rest="$NODE_CANDIDATES:"
  while [ -n "$rest" ]; do
    pattern=${rest%%:*}
    rest=${rest#*:}
    [ -n "$pattern" ] || continue
    # No field splitting (the home folder may hold a space), only the file pattern is expanded.
    IFS=''
    # shellcheck disable=SC2086
    found=$(newest $pattern)
    unset IFS
    if [ -n "$found" ] && works "$found"; then printf '%s' "$found"; return 0; fi
  done
  return 1
}

node_bin=$(find_node) || block "Node.js 18 or newer was not found, so this call cannot be checked. Install Node.js or put it on PATH."

case $0 in */*) dir=${0%/*} ;; *) dir=. ;; esac
message=$(printf '%s' "$input" | NODE_OPTIONS='' "$node_bin" "$dir/$script" "$profile" "$agent" 2>&1)
code=$?

case $code in
  0) exit 0 ;;
  2) printf '%s\n' "$message" >&2; exit 2 ;;
  *) block "the check itself failed (exit code $code), so the call is not allowed. $(printf '%s' "$message" | head -c 600)" ;;
esac
