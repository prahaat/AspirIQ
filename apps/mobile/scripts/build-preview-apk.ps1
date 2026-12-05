$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $PSScriptRoot
$drive = Split-Path -Qualifier $source
$scratch = Join-Path $drive ('q' + [guid]::NewGuid().ToString('N').Substring(0, 5))
$created = $false
$originalCi = $env:CI

try {
    New-Item -ItemType Directory -Path $scratch -ErrorAction Stop | Out-Null
    $created = $true
    $excluded = @('node_modules', 'android', 'ios', '.expo', 'dist', 'build', 'coverage')
    foreach ($item in Get-ChildItem -LiteralPath $source -Force) {
        if ($item.Name -in $excluded -or $item.Name -like '.env*') {
            continue
        }
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Cannot copy linked project item: $($item.FullName)"
        }
        Copy-Item -LiteralPath $item.FullName -Destination $scratch -Recurse
    }

    Push-Location $scratch
    try {
        $env:CI = '1'
        & npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Mobile dependency installation failed.' }
        & npx expo prebuild --platform android --no-install
        if ($LASTEXITCODE -ne 0) { throw 'Android project generation failed.' }
        Push-Location (Join-Path $scratch 'android')
        try {
            & .\gradlew.bat :app:assembleRelease --no-daemon --max-workers=2 '-Pexpo.android.cmakeObjectPathMax=240'
            if ($LASTEXITCODE -ne 0) { throw 'Android preview build failed.' }
        }
        finally {
            Pop-Location
        }
        $apk = Join-Path $scratch 'android\app\build\outputs\apk\release\app-release.apk'
        if (-not (Test-Path -LiteralPath $apk -PathType Leaf)) {
            throw 'The preview build did not produce the expected APK.'
        }
        $output = Join-Path $source 'build'
        New-Item -ItemType Directory -Path $output -Force | Out-Null
        Copy-Item -LiteralPath $apk -Destination (Join-Path $output 'aspiriq-preview.apk')
        Write-Output "Preview APK: $(Join-Path $output 'aspiriq-preview.apk')"
    }
    finally {
        Pop-Location
    }
}
finally {
    $env:CI = $originalCi
    if ($created) {
        if ($scratch -notmatch '^[A-Za-z]:\\q[a-f0-9]{5}$') {
            throw 'Refusing to remove an unexpected build directory.'
        }
        $extendedPath = '\\?\' + $scratch
        if ([IO.Directory]::Exists($extendedPath)) {
            [IO.Directory]::Delete($extendedPath, $true)
        }
    }
}
