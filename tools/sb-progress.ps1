# 교차범위 데이터 재생성 진행률 창 (읽기 전용 — 계산에는 영향 없음)
# 사용: powershell -NoExit -File tools\sb-progress.ps1 [-LogDir tools\_sb\prelog4] [-Sec 10]
param([string]$LogDir = "$PSScriptRoot\_sb\prelog4", [int]$Sec = 10)
$Host.UI.RawUI.WindowTitle = '유성감속기 설계실 · 데이터 재생성 진행률'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$start = Get-Date
$hist = @()
while ($true) {
  $rows = @(); $doneAll = 0; $totAll = 0
  foreach ($f in Get-ChildItem $LogDir -Filter *.txt | Sort-Object Name) {
    $name = $f.BaseName
    $lo = 8; $hi = 40
    if ($name -match '_a$') { $lo = 8; $hi = 22 } elseif ($name -match '_b$') { $lo = 23; $hi = 40 }
    $txt = Get-Content $f.FullName -Raw -Encoding UTF8
    if ($null -eq $txt) { $txt = '' }
    $tot = $hi - $lo + 1
    $ms = [regex]::Matches($txt, 'i(\d+):')
    $done = $ms.Count
    $fin = $txt -match '완료'
    if ($fin) { $done = $tot }
    $done = [Math]::Min($done, $tot)
    $doneAll += $done; $totAll += $tot
    $last = if ($ms.Count) { $ms[$ms.Count - 1].Groups[1].Value } else { '-' }
    $pct = [int](100 * $done / $tot)
    $bar = ('#' * [int]($pct / 5)).PadRight(20, '.')
    $state = if ($fin) { '완료' } elseif ($done -eq 0) { '첫 감속비 계산 중' } else { "감속비 $last 까지" }
    $rows += '{0,-14} [{1}] {2,3}%  {3,2}/{4,-2}  {5}' -f $name, $bar, $pct, $done, $tot, $state
  }
  $nproc = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'setbased-precompute' }).Count
  $now = Get-Date; $hist += [pscustomobject]@{ t = $now; d = $doneAll }
  $hist = @($hist | Where-Object { ($now - $_.t).TotalMinutes -le 30 })
  $eta = '계산 중'
  if ($hist.Count -ge 2) { $dd = $hist[-1].d - $hist[0].d; $dt = ($hist[-1].t - $hist[0].t).TotalMinutes
    if ($dd -gt 0 -and $dt -gt 0) { $rem = ($totAll - $doneAll) / ($dd / $dt); $eta = '{0:HH:mm} 경 (최근 30분 속도 기준, 남은 {1:N0}분)' -f $now.AddMinutes($rem), $rem } }
  Clear-Host
  Write-Host ' 교차범위 탐색 데이터 재생성 — 진행률' -ForegroundColor Cyan
  Write-Host (' 시작 {0:HH:mm}  ·  지금 {1:HH:mm}  ·  실행 중 프로세스 {2}개  ·  {3}초마다 갱신' -f $start, $now, $nproc, $Sec)
  Write-Host ''
  $rows | ForEach-Object { if ($_ -match '완료') { Write-Host $_ -ForegroundColor Green } else { Write-Host $_ } }
  Write-Host ''
  $pa = [int](100 * $doneAll / [Math]::Max(1, $totAll))
  Write-Host (' 전체 [{0}] {1}%  ({2}/{3} 감속비)' -f ('#' * [int]($pa / 2.5)).PadRight(40, '.'), $pa, $doneAll, $totAll) -ForegroundColor Yellow
  Write-Host (' 예상 완료: {0}' -f $eta)
  Write-Host ' (각 묶음 첫 감속비는 캐시가 없어 오래 걸리고, 뒤로 갈수록 빨라집니다. 이 창을 닫아도 계산은 계속됩니다.)' -ForegroundColor DarkGray
  if ($nproc -eq 0 -and $doneAll -ge $totAll) { Write-Host ' 모두 완료 — 합치기 단계로 넘어갑니다.' -ForegroundColor Green }
  Start-Sleep -Seconds $Sec
}
