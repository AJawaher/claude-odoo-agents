param([string]$Docx)
$tmp = Join-Path $env:TEMP ("docxcheck_" + [guid]::NewGuid().ToString("N"))
Copy-Item -LiteralPath $Docx -Destination "$tmp.zip"
Expand-Archive -LiteralPath "$tmp.zip" -DestinationPath $tmp
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead("$tmp.zip")
$dirEntries = @($zip.Entries | Where-Object { $_.FullName.EndsWith('/') }).Count
$zip.Dispose()
"Folder entries in zip: $dirEntries"
"Media files: " + @(Get-ChildItem "$tmp\word\media").Count
$xml = [IO.File]::ReadAllText("$tmp\word\document.xml")
$guide = Get-Content "$PSScriptRoot\..\content\guide.json" -Raw -Encoding utf8 | ConvertFrom-Json
$i = 0
foreach ($s in $guide.sections) {
  $i++
  $h = [Security.SecurityElement]::Escape("$i. " + $s.heading)
  "{0,-50} {1}" -f $h, $xml.Contains($h)
  foreach ($b in $s.blocks) { if ($b.heading) { $hh = [Security.SecurityElement]::Escape($b.heading); "  {0,-48} {1}" -f $hh, $xml.Contains($hh) } }
}
"TOC field: " + ([regex]::Match($xml, 'instrText[^>]*>\s*TOC[^<]*')).Value
"Figure captions: " + ([regex]::Matches($xml, ('Figure \d+ ' + [char]0x2013))).Count
"updateFields: " + ([IO.File]::ReadAllText("$tmp\word\settings.xml")).Contains('updateFields')
Remove-Item -Recurse -Force $tmp, "$tmp.zip"

