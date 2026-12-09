#!/usr/bin/env bash
# Runs one delegated Codex task in its git worktree and reports to the live dashboard.
# usage: scripts/run-codex-task.sh <TASK_ID>
set -u
ID="$1"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WT="$ROOT/.worktrees/$ID"
P="$ROOT/.progress"
node "$ROOT/scripts/progress.mjs" task "$ID" running "codex exec (xhigh) in .worktrees/$ID"
cat "$P/common.md" "$P/task-$ID.md" > "$P/prompt-$ID.full.md"
cd "$WT" || exit 1
# CODEX_EXTRA: optional extra flags, e.g. network access or extra writable dirs for a task
# shellcheck disable=SC2086
codex exec -s workspace-write --add-dir "$ROOT/node_modules" ${CODEX_EXTRA:-} \
  -c model_reasoning_effort=xhigh \
  --output-last-message "$P/codex-$ID.result.md" \
  - < "$P/prompt-$ID.full.md" > "$P/codex-$ID.log" 2>&1
RC=$?
if [ $RC -eq 0 ]; then
  node "$ROOT/scripts/progress.mjs" task "$ID" done "codex finished; awaiting Claude review"
else
  node "$ROOT/scripts/progress.mjs" task "$ID" failed "codex exit $RC"
fi
echo "codex task $ID exit $RC"
exit $RC
