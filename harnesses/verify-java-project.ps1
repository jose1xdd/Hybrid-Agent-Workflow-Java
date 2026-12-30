<#
.SYNOPSIS
  Deterministic Quality, Security & Clean Architecture Harness for Java 21 / Maven projects.
.PARAMETER ProjectDir
  Absolute path to the Java project root.
.PARAMETER Mode
  audit (static checks only) | compile (static + mvn test-compile) | test (static + mvn test)
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ProjectDir,

    [ValidateSet("audit", "compile", "test")]
    [string]$Mode = "audit"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $ProjectDir)) {
    Write-Output "HARNESS_STATUS=FAIL"
    Write-Output "ERROR: Project directory does not exist: $ProjectDir"
    exit 1
}

$violations = New-Object System.Collections.Generic.List[string]
$mainJavaDir = Join-Path $ProjectDir "src\main\java"

if (Test-Path $mainJavaDir) {
    $javaFiles = Get-ChildItem -Path $mainJavaDir -Recurse -Filter "*.java" -File
    foreach ($file in $javaFiles) {
        $rel = $file.FullName.Substring($ProjectDir.Length).TrimStart('\', '/')
        $lines = Get-Content -Path $file.FullName
        $isDomain = ($rel -match '(^|[\\/])domain([\\/]|$)')

        for ($i = 0; $i -lt $lines.Count; $i++) {
            $ln = $i + 1
            $line = $lines[$i]

            # 1. Clean Architecture: No Spring/JPA/Jackson inside domain
            if ($isDomain -and $line -match '^\s*import\s+(org\.springframework|jakarta\.persistence|javax\.persistence|org\.hibernate|com\.fasterxml\.jackson)\.') {
                $violations.Add("[CLEAN_ARCH][HIGH] ${rel}:${ln} -> Framework/JPA import forbidden in domain layer: $($line.Trim())")
            }

            # 2. SOLID (DIP): Field injection with @Autowired
            if ($line -match '^\s*@Autowired\b' -and ($i + 1 -lt $lines.Count) -and ($lines[$i + 1] -match '^\s*(private|protected|public)?\s*[\w<>?,\s]+\s+\w+\s*;')) {
                $violations.Add("[SOLID_DIP][HIGH] ${rel}:${ln} -> Field injection (@Autowired) forbidden; use constructor injection.")
            }

            # 3. OWASP: Potential SQL Injection via string concatenation
            if ($line -match '(executeQuery|executeUpdate|createNativeQuery)\s*\([^)]*\+') {
                $violations.Add("[OWASP_SQLI][CRITICAL] ${rel}:${ln} -> Potential SQL Injection via string concatenation; use PreparedStatement/named parameters.")
            }

            # 4. OWASP: Logging secrets / passwords
            if ($line -match 'log\.(info|debug|warn|error|trace)\s*\([^)]*(password|passwd|secret|apiKey|token)\b') {
                $violations.Add("[OWASP_SECRET][CRITICAL] ${rel}:${ln} -> Potential secret/password exposure in logs.")
            }

            # 5. Java bug: String comparison with ==
            if ($line -match '(==|!=)\s*"[^"]*"' -and $line -notmatch '^\s*//') {
                $violations.Add("[JAVA_BUG][HIGH] ${rel}:${ln} -> String compared with == / != instead of .equals().")
            }

            # 6. Clean Code: System.out / printStackTrace
            if ($line -match 'System\.(out|err)\.print' -or $line -match '\.printStackTrace\s*\(') {
                $violations.Add("[CLEAN_CODE][MEDIUM] ${rel}:${ln} -> Avoid System.out/err or printStackTrace(); use SLF4J logger.")
            }
        }
    }
}

$buildResult = "SKIPPED"
$pomPath = Join-Path $ProjectDir "pom.xml"
if ($Mode -in @("compile", "test") -and (Test-Path $pomPath)) {
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    $mvnGoal = if ($Mode -eq "compile") { "test-compile" } else { "test" }
    Push-Location $ProjectDir
    try {
        $mvnOut = & mvn -B -q $mvnGoal 2>&1 | Out-String
        if ($LASTEXITCODE -eq 0) {
            $buildResult = "PASS ($mvnGoal)"
        } else {
            $buildResult = "FAIL ($mvnGoal)"
            $snippet = ($mvnOut.Trim() -split "`r?`n" | Select-Object -Last 25) -join "`n"
            $violations.Add("[MAVEN_BUILD][CRITICAL] mvn $mvnGoal failed:`n$snippet")
        }
    } finally {
        Pop-Location
    }
}

Write-Output "=== JAVA QUALITY & CLEAN ARCHITECTURE HARNESS ==="
Write-Output "Project: $ProjectDir"
Write-Output "Mode: $Mode | Build: $buildResult | Violations: $($violations.Count)"

if ($violations.Count -gt 0) {
    Write-Output "HARNESS_STATUS=FAIL"
    foreach ($v in $violations) {
        Write-Output $v
    }
    exit 1
} else {
    Write-Output "HARNESS_STATUS=PASS"
    exit 0
}
