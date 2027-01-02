param([string]$Sdk='', [string]$Python='python', [switch]$Offline, [switch]$Smoke)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
if ($Sdk) { $Sdk=(Resolve-Path -LiteralPath $Sdk).Path }
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
if ((& $node -p "process.version+' '+process.arch") -ne 'v26.15.1 x64') {throw 'Build with Node 26.15.1 x64 (see packaging/NODE-LICENSE.txt)'}
& $Python -c "import sys,msilib; assert sys.version_info[:2]==(3,12) and msilib.AMD64"
if ($LASTEXITCODE) {throw 'Build with 64-bit CPython 3.12'}
$dist=(New-Item -Path dist -ItemType Directory -Force).FullName
if (!$Sdk) {
  $zip=Join-Path $dist 'webview.zip'
  $Sdk=Join-Path $dist 'sdk'
  if (!$Offline) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg' -OutFile $zip
  }
  if ((Get-FileHash $zip).Hash -ne 'D035807B2AABA871E8C014759626F566E96934E6CE6F0587056EE81D5228C373'){throw 'WebView2 checksum failed'}
  Expand-Archive -LiteralPath $zip -DestinationPath $Sdk -Force
}
if(Test-Path -LiteralPath "$dist\win9") {
  Move-Item -LiteralPath "$dist\win9" -Destination (Join-Path $dist ("prior-"+[guid]::NewGuid().ToString("N")))
}
$out=(New-Item -ItemType Directory -Path "$dist\win9").FullName
Copy-Item package.json,package-lock.json $out
$flags=@('ci','--omit=dev','--ignore-scripts','--no-fund','--no-audit','--prefix',$out)
if($Offline){$flags+='--offline'}
& npm.cmd @flags
if($LASTEXITCODE){throw 'npm ci failed'}
Remove-Item -LiteralPath "$out\package-lock.json"
Copy-Item -LiteralPath $node -Destination "$out\engine.exe"
Copy-Item src,ui,reference -Destination $out -Recurse
Copy-Item LICENSE,THIRD-PARTY-NOTICES.md,packaging/*-LICENSE.txt -Destination $out
$csc='C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
Copy-Item "$sdk\lib\net462\Microsoft.Web.WebView2.Core.dll","$sdk\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$sdk\runtimes\win-x64\native\WebView2Loader.dll" $out -Force
Copy-Item ui/icon.ico "$out\SteamFarmer.ico" -Force
& $csc /nologo /codepage:65001 /optimize+ /target:winexe /platform:x64 /win32icon:ui\icon.ico /r:System.Web.Extensions.dll /r:System.Security.dll /r:"$out\Microsoft.Web.WebView2.Core.dll" /r:"$out\Microsoft.Web.WebView2.WinForms.dll" /out:"$out\SteamFarmer.exe" desktop\Host.cs
if ($LASTEXITCODE){throw 'Native compilation failed'}
& $Python packaging/windows.py
if ($LASTEXITCODE){throw 'MSI build failed'}
if ($Smoke){& $Python packaging/verify.py --smoke}
else {& $Python packaging/verify.py}
if ($LASTEXITCODE){throw 'Package verification failed'}
