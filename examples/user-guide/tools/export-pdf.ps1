param([string]$Docx, [string]$Pdf)
$word = $null; $doc = $null
$pidsBefore = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  # Open read-only, no conversion dialog, no recent-files entry.
  $doc = $word.Documents.Open($Docx, $false, $true, $false)
  # Refresh the TOC and page fields in memory (the .docx on disk is not modified).
  foreach ($t in $doc.TablesOfContents) { $t.Update() }
  $doc.Fields.Update() | Out-Null
  $doc.Repaginate()
  "Pages: " + $doc.ComputeStatistics(2)
  "TOC entries: " + $doc.TablesOfContents.Item(1).Range.Paragraphs.Count
  $doc.ExportAsFixedFormat($Pdf, 17)  # 17 = wdExportFormatPDF
  "PDF: $Pdf"
} finally {
  # PS 5.1: Word's Close/Quit take [ref] arguments; mark the document saved and call them without arguments.
  if ($doc) { try { $doc.Saved = $true; $doc.Close() | Out-Null } catch { "Close: $($_.Exception.Message)" }; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($doc) }
  if ($word) { try { $word.Quit() | Out-Null } catch { "Quit: $($_.Exception.Message)" }; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  Start-Sleep -Seconds 3
  # Word sometimes drops the COM connection after ExportAsFixedFormat (RPC_E_DISCONNECTED) and keeps running:
  # stop only the Word process this script started.
  Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $pidsBefore -notcontains $_.Id } | ForEach-Object { "Stopping leftover Word process $($_.Id)"; Stop-Process -Id $_.Id -Confirm:$false }
}
