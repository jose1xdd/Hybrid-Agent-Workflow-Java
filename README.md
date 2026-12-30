# Hybrid Agent Workflow — Java (AGY Cloud Planner + Local OpenCode Subagents via MCP)

Arquitectura híbrida de agentes de desarrollo en **Java 21 / Spring Boot / Maven** diseñada para **ahorrar tokens de nube** aprovechando una GPU local (**AMD Radeon RX 9060 XT de 16 GB VRAM / RDNA 4**).

* **Orquestador / Planner (Nube — Antigravity / AGY):** Planifica, diseña contratos, coordina subtareas y aprueba la entrega final usando el mínimo de tokens.
* **4 Subagentes Especializados (Local — OpenCode + Ollama `gemma4:12b`, costo `$0`):**
  * **`java-coder`**: Implementación y refactorización en Java 21, Spring Boot, Maven/Gradle con compilación obligatoria (`mvn test-compile`).
  * **`db-expert`**: Diseño relacional, migraciones seguras Flyway/Liquibase, índices, optimización SQL y detección de N+1 en JPA/Hibernate.
  * **`qa-engineer`**: Pruebas unitarias y de integración (JUnit 5, Mockito, AssertJ, Testcontainers) y ejecución real de `mvn test`.
  * **`auditor-reviewer`**: Auditoría y revisión en modo **estrictamente solo lectura** (OWASP Top 10, SOLID, concurrencia, null-safety, diffs ordenados por severidad).

---

## Arquitectura

```mermaid
flowchart TD
    User["Usuario (agy CLI)"] --> AGY["Planner / Orquestador (AGY - Nube)"]
    AGY -->|"Delega vía MCP"| MCP["MCP Server: opencode-subagents (Node.js stdio)\nSemáforo VRAM: máx 2 en paralelo"]
    MCP -->|"opencode run --agent db-expert"| DB["db-expert\n(SQL, Migraciones, JPA/N+1)"]
    MCP -->|"opencode run --agent java-coder"| JAVA["java-coder\n(Java 21, Spring Boot, SOLID)"]
    MCP -->|"opencode run --agent qa-engineer"| QA["qa-engineer\n(JUnit 5, Mockito, mvn test)"]
    MCP -->|"opencode run --agent auditor-reviewer"| AUD["auditor-reviewer\n(Solo lectura: OWASP, Diffs)"]
    DB & JAVA & QA & AUD -->|"API OpenAI local :11434/v1"| OLLAMA["Ollama (Vulkan + Flash Attention + KV Q8_0)\ngemma4:12b — RX 9060 XT 16 GB VRAM"]
    OLLAMA -->|"Resumen compacto"| MCP
    MCP -->|"Resultado limpio"| AGY
```

---

## Benchmark Real en AMD Radeon RX 9060 XT (16 GB VRAM, Windows)

### 1. Comparativa de Modelos (16K ctx)
| Modelo | Generación | Prompt Eval | GPU Offload | Java 21 Checks | Tool Calling |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`gemma4:12b` (Seleccionado)** | **68.3 tok/s** | 250.1 tok/s | **100% GPU** | **3/3** | **PASS** |
| `qwen3:14b` | 31.2 tok/s | 271.2 tok/s | 100% GPU | 2/3 | PASS |
| `qwen2.5-coder:14b` | 31.7 tok/s | 421.6 tok/s | 100% GPU | 3/3 | **FAIL** |

### 2. Optimización de Backend y Contexto Largo (`gemma4:12b`, 5,775 tokens de entrada Java a 32K ctx)
Configuración ganadora: **ROCm nativo** (Ollama `0.40+`, sin `OLLAMA_VULKAN`), `OLLAMA_CONTEXT_LENGTH=32768`, `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`, `OLLAMA_NUM_PARALLEL=2`.

| Perfil | Backend | Contexto | KV Cache | Parallel | Prompt (tok/s) | Generación (tok/s) | GPU |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`rocm_32k_q8_p2` (Ganador)** | **ROCm nativo** | **32,768** | **`q8_0`** | **2** | **1,189.9** | **64.3** | **100% GPU** |
| `rocm_32k_q8_p1` | ROCm nativo | 32,768 | `q8_0` | 1 | 1,194.5 | 62.1 | 100% GPU |
| `vulkan_32k_q8_p2` | Vulkan | 32,768 | `q8_0` | 2 | 1,127.8 | 64.1 | 100% GPU |

---

## Estructura del Repositorio

```text
.
├── agy/
│   ├── mcp_config.example.json          # Registro del servidor MCP en ~/.gemini/config/mcp_config.json
│   └── skills/
│       └── hybrid-java-team/
│           └── SKILL.md                 # Skill de orquestación para AGY
├── mcp-server/
│   └── opencode-subagents/
│       ├── index.mjs                    # Puente MCP stdio (semáforo VRAM, NDJSON parser, stdio ignore)
│       └── package.json
├── opencode/
│   ├── opencode.json                    # Proveedor local Ollama con gemma4:12b (32K ctx)
│   └── agents/
│       ├── local-planner.md             # Orquestador 100% local (modo primary, 0 tokens de nube)
│       ├── java-coder.md
│       ├── db-expert.md
│       ├── qa-engineer.md
│       └── auditor-reviewer.md
└── scripts/
    ├── benchmark.mjs                    # Script de benchmark (tok/s, GPU offload, Java, tool calling)
    └── setup-windows.ps1                # Script de configuración de variables de entorno y copias en Windows
```

---

## Instalación Rápida (Windows)

### 1. Prerrequisitos
* **Node.js 20+**, **Ollama**, **OpenCode CLI**, **Java 21 (Temurin)** y **Apache Maven 3.9+**.

### 2. Configurar Ollama para GPU AMD (16 GB VRAM) y descargar el modelo
```powershell
.\scripts\setup-windows.ps1
ollama pull gemma4:12b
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

Los mismos 4 subagentes son **retrocompatibles directamente con OpenCode**, sin usar AGY ni consumir tokens de nube:

1. **Modo interactivo (TUI):**
   ```powershell
   cd C:\ruta\de\tu\proyecto-java
   opencode
   ```
   * Pulsa `Tab` para elegir **`local-planner`** (orquesta automáticamente a `db-expert`, `java-coder`, `qa-engineer` y `auditor-reviewer`).
   * O invoca cualquier subagente directamente escribiendo `@java-coder`, `@db-expert`, `@qa-engineer` o `@auditor-reviewer`.

2. **Modo CLI directo (una sola tarea):**
   ```powershell
   opencode run --agent local-planner "Crea un servicio OrderService en Java 21 con tests JUnit 5 y audítalo"
   opencode run --agent auditor-reviewer "Audita el código actual en busca de bugs y vulnerabilidades OWASP"
   ```
