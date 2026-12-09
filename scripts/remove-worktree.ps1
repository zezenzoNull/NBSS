# Safely remove a task worktree: unlink the node_modules junction FIRST so that
# deleting the worktree can never delete the shared node_modules through the link.
param([Parameter(Mandatory)][string]$Id)
$wt = Join-Path $PSScriptRoot "..\.worktrees\$Id"
$nm = Join-Path $wt 'node_modules'
if ((Get-Item $nm -ErrorAction SilentlyContinue).LinkType -eq 'Junction') { cmd /c rmdir "$nm" | Out-Null }
if (Test-Path $nm) { throw "node_modules still present in $wt - refusing to delete" }
git worktree remove --force $wt
git worktree prune
