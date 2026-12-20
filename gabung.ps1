# Gabungkan seluruh isi project menjadi satu file teks (gabungan.txt)
$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }
Set-Location $root

$out = Join-Path $root 'gabungan.txt'

$skipDirs = @('node_modules', '.git', 'dist', 'build', '.vercel', '.vite', '.next', 'coverage', '.idea', '.vscode')
$skipNames = @('package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'star-collection.html')
$skipPatterns = @('^\.env', '^gabungan.*\.txt$', '\.(pem|key|pfx|p12|log)$')
$skipExt = @('.png','.jpg','.jpeg','.gif','.webp','.avif','.ico','.mp4','.webm','.mp3','.wav','.ogg',
             '.woff','.woff2','.ttf','.otf','.zip','.rar','.7z','.pdf','.exe','.dll','.map','.tsbuildinfo')
$maxBytes = 1MB

$utf8 = New-Object System.Text.UTF8Encoding($false)
$writer = New-Object System.IO.StreamWriter($out, $false, $utf8)
$count = 0; $skipped = @()

try {
  Get-ChildItem -Path $root -Recurse -File -Force | Where-Object {
    $rel = $_.FullName.Substring($root.Length).TrimStart('\')
    $parts = $rel.Split('\')
    $dirParts = if ($parts.Length -gt 1) { $parts[0..($parts.Length - 2)] } else { @() }
    foreach ($d in $dirParts) { if ($skipDirs -contains $d) { return $false } }
    if ($skipNames -contains $_.Name) { return $false }
    foreach ($p in $skipPatterns) { if ($_.Name -match $p) { return $false } }
    if ($skipExt -contains $_.Extension.ToLower()) { return $false }
    return $true
  } | Sort-Object FullName | ForEach-Object {
    $rel = $_.FullName.Substring($root.Length)
    if ($_.Length -gt $maxBytes) { $skipped += "$rel (terlalu besar)"; return }
    $bytes = [System.IO.File]::ReadAllBytes($_.FullName)
    if ($bytes -contains 0) { $skipped += "$rel (biner)"; return }
    $text = $utf8.GetString($bytes)
    $writer.WriteLine("===== $rel =====")
    $writer.WriteLine($text)
    $writer.WriteLine()
    $count++
  }
}
finally { $writer.Close() }

Write-Host "Selesai: $count file -> $out" -ForegroundColor Green
if ($skipped.Count) { Write-Host "Dilewati:" -ForegroundColor Yellow; $skipped | ForEach-Object { "  $_" } }
