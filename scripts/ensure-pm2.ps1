# Make sure the bot is running under pm2. Safe to run any number of times:
# it does nothing when `naki` is already online, so it never starts a second copy.
# Run by the Task Scheduler task "NAKI bot (pm2 resurrect)" at logon, on unlock
# and on wake from sleep.

$pm2 = Join-Path $env:APPDATA 'npm\pm2.cmd'
$log = Join-Path $env:USERPROFILE '.pm2\ensure-naki.log'

function Write-Log($msg) {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Out-File -FilePath $log -Append -Encoding utf8
}

# `pm2 pid` also starts the pm2 daemon if it is not running.
$procId = (& $pm2 pid naki | Select-Object -Last 1)
if ("$procId".Trim() -match '^[1-9]\d*$') { exit 0 }

& $pm2 describe naki *> $null
if ($LASTEXITCODE -eq 0) {
  Write-Log 'naki is known to pm2 but not running: pm2 restart naki'
  & $pm2 restart naki *> $null
} else {
  Write-Log 'naki not in pm2: pm2 resurrect'
  & $pm2 resurrect *> $null
}
Write-Log "done (exit $LASTEXITCODE)"
