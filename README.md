# Hybrid Agent Workflow — Java (AGY Cloud Planner + Local OpenCode Subagents via MCP)

Arquitectura híbrida de agentes de desarrollo en **Java 21 / Spring Boot / Maven** diseñada para **ahorrar tokens de nube** aprovechando una GPU local (**AMD Radeon RX 9060 XT de 16 GB VRAM / RDNA 4**).

* **Orquestador / Planner (Nube — Antigravity / AGY):** Planifica, diseña contratos, coordina subtareas y aprueba la entrega final usando el mínimo de tokens.
* **4 Subagentes Especializados (Local — OpenCode + Ollama `gpt-oss:20b`, costo `$0`):**
  * **`java-coder`**: Implementación y refactorización en Java 21, Spring Boot, Maven/Gradle con compilación obligatoria (`mvn test-compile`).
  * **`db-expert`**: Diseño relacional, migraciones seguras Flyway/Liquibase, índices, optimización SQL y detección de N+1 en JPA/Hibernate.
  * **`qa-engineer`**: Pruebas unitarias y de integración (JUnit 5, Mockito, AssertJ, Testcontainers) y ejecución real de `mvn test`.
  * **`auditor-reviewer`**: Auditoría y revisión en modo **estrictamente solo lectura** (OWASP Top 10, SOLID, concurrencia, null-safety, diffs ordenados por severidad).
* **Retrocompatibilidad 100% Local en OpenCode:** Incluye `local-planner` para operar completamente offline sin gastar tokens de nube.

---

## Arquitectura

```mermaid
flowchart TD
    User["Usuario (agy CLI / OpenCode)"] --> AGY["Planner / Orquestador (AGY Nube o local-planner)"]
    AGY -->|"Delega vía MCP"| MCP["MCP Server: opencode-subagents (Node.js stdio)\nSemáforo VRAM: 1 activo (cola automática)"]
    MCP -->|"opencode run --agent db-expert"| DB["db-expert\n(SQL, Migraciones, JPA/N+1)"]
    MCP -->|"opencode run --agent java-coder"| JAVA["java-coder\n(Java 21, Spring Boot, SOLID)"]
    MCP -->|"opencode run --agent qa-engineer"| QA["qa-engineer\n(JUnit 5, Mockito, mvn test)"]
    MCP -->|"opencode run --agent auditor-reviewer"| AUD["auditor-reviewer\n(Solo lectura: OWASP, Diffs)"]
    DB & JAVA & QA & AUD -->|"API OpenAI local :11434/v1"| OLLAMA["Ollama (ROCm v7.1 + Flash Attention + KV Q8_0)\ngpt-oss:20b — 32K ctx, 12 GB VRAM (100% GPU)"]
    OLLAMA -->|"Resumen compacto"| MCP
    MCP -->|"Resultado limpio"| AGY
```

---

## Benchmark Real en AMD Radeon RX 9060 XT (16 GB VRAM, Windows + ROCm v7.1)

### 1. Benchmark de Inteligencia (4 roles reales, /16 puntos) + Velocidad
Incluye compilación real con **`javac` (JDK 21)** y prueba de **200 transferencias concurrentes anti-deadlock**, optimización **PostgreSQL/JPA N+1**, auditoría **OWASP (4 bugs sembrados)** y **QA + Tool Calling**.

| Modelo | Java 21 + Concurrencia (/4) | BD / SQL / JPA (/4) | Auditor OWASP (/4) | QA + Tool Calling (/4) | **TOTAL (/16)** | **Velocidad** | **VRAM (`ollama ps`)** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`gpt-oss:20b` (Ganador)** | **4/4** *(compila + 3/3 runtime)* | **4/4** | **4/4** | **4/4** | **16 / 16 (100%)** | **67.3 tok/s** | **12 GB (100% GPU)** |
| `devstral` (24B) | **4/4** *(compila + 3/3 runtime)* | 2/4 | **4/4** | **4/4** | 14 / 16 | 18.9 tok/s | 15 GB (100% GPU) |
| `gemma4:12b (think=false)` | 0/4 *(1 typo de compilación)* | **4/4** | **4/4** | **4/4** | 12 / 16 | 58.1 tok/s | ~8–10 GB (100% GPU) |
| `qwen2.5-coder:14b` | 3/4 *(falló concurrencia)* | 3/4 | **4/4** | 2/4 *(tool call FAIL)* | 12 / 16 | 31.2 tok/s | 12 GB (100% GPU) |
| `qwen3:14b (think=false)` | 0/4 | 3/4 | 3/4 | **4/4** | 10 / 16 | 31.2 tok/s | 11 GB (100% GPU) |

### 2. Rendimiento a 32,768 Tokens de Contexto (`ROCm v7.1`, `q8_0`, `Flash Attention`)
| Modelo (32K ctx) | Prompt Eval (lectura) | Generación | VRAM | GPU |
| :--- | :---: | :---: | :---: | :---: |
| **`gpt-oss:20b` (`parallel=1`)** | **1,577.0 tok/s** | **65.1 tok/s** | **12 GB** | **100% GPU** |
| `gemma4:12b` (`parallel=2`) | 1,189.9 tok/s | 64.3 tok/s | ~10 GB | 100% GPU |

---

## Estructura del Repositorio

```text
.
├── agy/
│   ├── mcp_config.example.json          # Registro del servidor MCP en ~/.gemini/config/mcp_config.json
│   └── skills/
│       └── hybrid-java-team/
│           └── SKILL.md                 # Skill de orquestación para AGY
├── harnesses/
│   ├── java/
│   │   └── CleanArchitectureArchTest.java  # Fitness functions ArchUnit (Clean Architecture + SOLID)
│   ├── verify-java-project.ps1             # Gate estático + Maven (Clean Arch, SOLID, OWASP, compile/test)
│   └── eval-agents.mjs                     # Harness de regresión y cumplimiento de guardrails
├── mcp-server/
│   ├── opencode-subagents/
│   │   ├── index.mjs                    # Puente MCP stdio v1.1 (semáforo VRAM, Git diff telemetry, run_java_harness)
│   │   └── package.json
│   └── postgres-dba/
│       ├── index.mjs                    # Servidor MCP seguro para PostgreSQL 17 (READ ONLY, EXPLAIN, DDL guardado)
│       └── package.json
├── opencode/
│   ├── opencode.json                    # Proveedor local Ollama con gpt-oss:20b (32K ctx)
│   └── agents/
│       ├── local-planner.md             # Orquestador 100% local (modo primary, 0 tokens de nube)
│       ├── java-coder.md
│       ├── db-expert.md
│       ├── qa-engineer.md
│       └── auditor-reviewer.md
├── skills/                              # 6 skills estándar retrocompatibles (OpenCode + AGY)
│   ├── java-architecture-clean-hexagonal/SKILL.md
│   ├── java-solid-clean-code/SKILL.md
│   ├── relational-db-normalization-sql/SKILL.md
│   ├── qa-blackbox-whitebox-testing/SKILL.md
│   ├── security-owasp-audit/SKILL.md
│   └── api-and-handoff-standards/SKILL.md
└── scripts/
    ├── benchmark.mjs                    # Script de benchmark rápido
    └── setup-windows.ps1                # Script de configuración de variables de entorno en Windows
```

---

## Instalación Rápida (Windows)

### 1. Prerrequisitos
* **Node.js 20+**, **Ollama 0.40+**, **OpenCode CLI**, **Java 21 (Temurin)** y **Apache Maven 3.9+**.

### 2. Configurar Ollama para GPU AMD (16 GB VRAM) y descargar el modelo ganador
```powershell
.\scripts\setup-windows.ps1
ollama pull gpt-oss:20b
```

### 3. Instalar dependencias del servidor MCP
```powershell
cd mcp-server\opencode-subagents
npm install
```

### 4. Copiar configuraciones
* Copia `opencode/opencode.json` y `opencode/agents/*.md` a `~/.config/opencode/`.
* Copia `agy/skills/hybrid-java-team/SKILL.md` a `~/.gemini/config/skills/hybrid-java-team/SKILL.md`.
* Registra el servidor MCP en `~/.gemini/config/mcp_config.json` tomando como base `agy/mcp_config.example.json`.

### 5. Verificar en AGY
Ejecuta `/mcp` en `agy` CLI y confirma que `opencode-subagents` aparezca conectado con las 4 herramientas:
* `delegate_java_coder`
* `delegate_db_expert`
* `delegate_qa`
* `delegate_auditor`

---

## Modo 100% Local desde OpenCode (0 tokens de nube)

Los mismos 4 subagentes están fijados a `ollama/gpt-oss:20b` y son **retrocompatibles directamente con OpenCode**:

```powershell
cd C:\ruta\de\tu\proyecto-java
opencode
```
* Pulsa `Tab` para elegir **`local-planner`** (o cualquier modelo fuerte de nube en OpenCode como planeador; los 4 subagentes siempre correrán localmente en `gpt-oss:20b`).
* O invoca un subagente directo por CLI:
  ```powershell
  opencode run --agent local-planner "Crea un servicio OrderService en Java 21 con tests JUnit 5 y audítalo"
  ```
