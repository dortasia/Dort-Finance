param(
    [ValidateSet('Dev', 'Start')]
    [string]$Mode = 'Dev'
)

$ErrorActionPreference = 'Stop'
if (!$env:JAVA_HOME -or !(Test-Path (Join-Path $env:JAVA_HOME 'bin/javac.exe'))) {
    $compiler = Get-Command javac.exe -ErrorAction SilentlyContinue
    if (!$compiler) { throw 'Install JDK 21 and set JAVA_HOME to its directory.' }
    $env:JAVA_HOME = Split-Path (Split-Path $compiler.Source)
}

Push-Location $PSScriptRoot
try {
    if ($Mode -eq 'Start') {
        & .\mvnw.cmd -B -ntp package
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        & (Join-Path $env:JAVA_HOME 'bin/java.exe') -jar target/dort-backend-1.0.0.jar
    } else {
        & .\mvnw.cmd -B -ntp spring-boot:run
    }
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
