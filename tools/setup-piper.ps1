# Downloads Piper (offline neural text-to-speech) and voices into <repo>\.piper
# Usage:  powershell -ExecutionPolicy Bypass -File tools\setup-piper.ps1 [-Voices en_US-lessac-medium,fr_FR-siwis-medium]
param(
  [string[]]$Voices = @("en_US-lessac-medium", "fr_FR-siwis-medium")
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$root = Join-Path (Split-Path -Parent $PSScriptRoot) ".piper"
New-Item -ItemType Directory -Force (Join-Path $root "voices") | Out-Null

$exe = Join-Path $root "piper\piper.exe"
if (-not (Test-Path $exe)) {
  $zip = Join-Path $root "piper_windows_amd64.zip"
  Write-Host "Downloading Piper for Windows..."
  Invoke-WebRequest -UseBasicParsing "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip" -OutFile $zip
  Expand-Archive $zip -DestinationPath $root -Force
  Remove-Item $zip
}

$base = "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0"
foreach ($v in $Voices) {
  # en_US-lessac-medium  ->  en/en_US/lessac/medium/en_US-lessac-medium.onnx
  $locale, $name, $quality = $v -split "-", 3
  $lang = ($locale -split "_")[0]
  foreach ($ext in ".onnx", ".onnx.json") {
    $out = Join-Path $root "voices\$v$ext"
    if (-not (Test-Path $out)) {
      Write-Host "Downloading voice $v$ext..."
      Invoke-WebRequest -UseBasicParsing "$base/$lang/$locale/$name/$quality/$v$ext" -OutFile $out
    }
  }
}
Write-Host "Piper ready in $root"
Write-Host "Test: 'Hello from Piper.' | & '$exe' --model '$root\voices\$($Voices[0]).onnx' --output_file test.wav"
