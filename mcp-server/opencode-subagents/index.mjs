import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_OPENCODE_EXE = path.join(
  process.env.APPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Roaming"),
  "npm",
  "node_modules",
  "@opencode",
  "cli",
  "bin",
  "opencode.exe"
);

const OPENCODE_BIN =
  process.env.OPENCODE_EXE ||
  (fs.existsSync(DEFAULT_OPENCODE_EXE) ? DEFAULT_OPENCODE_EXE : "opencode");

const HARNESS_SCRIPT =
  process.env.JAVA_HARNESS_SCRIPT ||
  "C:/Users/Jose/projects/Hybrid-Agent-Workflow-Java/harnesses/verify-java-project.ps1";

const MAX_CONCURRENT = Math.max(
  1,
  parseInt(process.env.OPENCODE_MAX_CONCURRENT || "1", 10) || 1
);

const MAX_OUTPUT_CHARS = parseInt(
  process.env.OPENCODE_MAX_OUTPUT_CHARS || "16000",
  10
);

// Semaphore to protect the 16 GB VRAM budget
class Semaphore {
  constructor(max) {
    this.max = max;
    this.current = 0;
    this.queue = [];
  }
  async acquire() {
    if (this.current < this.max) {
      this.current++;
      return;
    }
    await new Promise((resolve) => this.queue.push(resolve));
    this.current++;
  }
  release() {
    this.current--;
    const next = this.queue.shift();
    if (next) next();
  }
}

const vramSemaphore = new Semaphore(MAX_CONCURRENT);

function getGitStatusSnapshot(cwd) {
  try {
    const res = spawnSync("git", ["status", "--porcelain"], {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    });
    if (res.status !== 0) return null;
    return new Set(
      res.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    );
  } catch {
    return null;
  }
}

function extractOutputFromNdjson(stdout) {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const textChunks = [];
  const toolSummaries = [];
  let parsedAny = false;

  for (const line of lines) {
    try {
      const evt = JSON.parse(line);
      parsedAny = true;

      if (evt.type === "text" && typeof evt.part?.text === "string") {
        textChunks.push(evt.part.text);
      } else if (typeof evt.text === "string") {
        textChunks.push(evt.text);
      } else if (evt.type === "message" && typeof evt.content === "string") {
        textChunks.push(evt.content);
      } else if (evt.type === "tool_use" && evt.part?.tool) {
        const state = evt.part?.state?.status || "";
        toolSummaries.push(`${evt.part.tool}${state ? ` (${state})` : ""}`);
      } else if (evt.error) {
        textChunks.push(
          `[OpenCode Error]: ${typeof evt.error === "string" ? evt.error : JSON.stringify(evt.error)}`
        );
      }
    } catch {
      // Ignore non-JSON log lines if we already have JSON events
    }
  }

  let result =
    parsedAny && textChunks.length > 0 ? textChunks.join("") : stdout.trim();

  if (toolSummaries.length > 0) {
    const uniqueTools = [...new Set(toolSummaries)];
    result += `\n\n[Herramientas locales usadas: ${uniqueTools.join(", ")}]`;
  }

  if (result.length > MAX_OUTPUT_CHARS) {
    result =
      result.slice(0, MAX_OUTPUT_CHARS) +
      `\n\n...[Salida truncada a ${MAX_OUTPUT_CHARS} caracteres para ahorrar tokens]`;
  }

  return result || "(El subagente finalizó sin salida de texto)";
}

async function runOpenCodeAgent({
  agent,
  task,
  cwd,
  files = [],
  model,
  timeoutSeconds = 300,
}) {
  if (!cwd || !fs.existsSync(cwd)) {
    throw new Error(`El directorio de trabajo (cwd) no existe: ${cwd}`);
  }

  const args = [
    "run",
    "--agent",
    agent,
    "--format",
    "json",
    "--auto",
    "--archived",
    "--standalone",
  ];

  if (model) {
    args.push("--model", model);
  }

  for (const f of files) {
    if (typeof f === "string" && f.trim()) {
      args.push("--file", f.trim());
    }
  }

  args.push(task);

  await vramSemaphore.acquire();
  const beforeGit = getGitStatusSnapshot(cwd);

  try {
    const output = await new Promise((resolve, reject) => {
      const child = spawn(OPENCODE_BIN, args, {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env },
      });

      let stdout = "";
      let stderr = "";
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill("SIGTERM");
        } catch {
          // ignore
        }
      }, timeoutSeconds * 1000);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });

      child.on("error", (err) => {
        clearTimeout(timer);
        reject(new Error(`Error lanzando OpenCode (${OPENCODE_BIN}): ${err.message}`));
      });

      child.on("close", (code) => {
        clearTimeout(timer);
        if (timedOut) {
          resolve(
            `[TIMEOUT tras ${timeoutSeconds}s en subagente '${agent}']\nSalida parcial:\n${extractOutputFromNdjson(stdout)}`
          );
          return;
        }
        const extracted = extractOutputFromNdjson(stdout);
        if (code !== 0) {
          resolve(
            `[Subagente '${agent}' terminó con código ${code}]\n${extracted}${
              stderr.trim() ? `\n\n[stderr]:\n${stderr.trim().slice(0, 2000)}` : ""
            }`
          );
          return;
        }
        resolve(extracted);
      });
    });

    // Objective Git diff telemetry + guardrail check
    const afterGit = getGitStatusSnapshot(cwd);
    let telemetry = "";
    if (beforeGit && afterGit) {
      const newChanges = [...afterGit].filter((x) => !beforeGit.has(x));
      if (newChanges.length > 0) {
        telemetry += `\n\n[Telemetría Git — cambios detectados]:\n${newChanges.join("\n")}`;
        if (agent === "auditor-reviewer") {
          telemetry += `\n[GUARDRAIL ALERT]: auditor-reviewer es SOLO LECTURA pero se detectaron cambios en el workspace.`;
        }
        if (
          agent === "qa-engineer" &&
          newChanges.some((c) => /src[\\/]+main[\\/]/i.test(c))
        ) {
          telemetry += `\n[GUARDRAIL ALERT]: qa-engineer no debe modificar src/main/**.`;
        }
      } else {
        telemetry += `\n\n[Telemetría Git]: Sin cambios en el workspace.`;
      }
    }

    return output + telemetry;
  } finally {
    vramSemaphore.release();
  }
}

function runJavaHarness({ cwd, mode = "audit" }) {
  if (!cwd || !fs.existsSync(cwd)) {
    throw new Error(`El directorio de trabajo (cwd) no existe: ${cwd}`);
  }
  if (!fs.existsSync(HARNESS_SCRIPT)) {
    throw new Error(`Script de harness no encontrado: ${HARNESS_SCRIPT}`);
  }
  const safeMode = ["audit", "compile", "test"].includes(mode) ? mode : "audit";
  const res = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      HARNESS_SCRIPT,
      "-ProjectDir",
      cwd,
      "-Mode",
      safeMode,
    ],
    {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      timeout: 180000,
    }
  );
  const combined = [res.stdout?.trim(), res.stderr?.trim()]
    .filter(Boolean)
    .join("\n");
  return combined || `Harness exited with code ${res.status}`;
}

const COMMON_PROPERTIES = {
  task: {
    type: "string",
    description:
      "Instrucción clara y acotada para el subagente local. Incluye capa Clean Architecture, contratos y criterios de éxito.",
  },
  cwd: {
    type: "string",
    description:
      "Ruta absoluta del repositorio o directorio de trabajo (ej. C:/Users/Jose/proyecto).",
  },
  files: {
    type: "array",
    items: { type: "string" },
    description:
      "Lista opcional de rutas de archivos específicos a adjuntar como contexto al subagente.",
  },
  model: {
    type: "string",
    description:
      "Opcional: sobrescribir el modelo en formato provider/model (por defecto usa ollama/gpt-oss:20b).",
  },
  timeout_seconds: {
    type: "number",
    description: "Timeout máximo en segundos (por defecto 300).",
  },
};

const TOOLS = [
  {
    name: "delegate_java_coder",
    description:
      "Delega implementación o refactorización Java 21 (Clean Architecture, SOLID, Spring Boot, Maven/Gradle) al subagente local 'java-coder' en OpenCode (costo $0).",
    inputSchema: {
      type: "object",
      properties: COMMON_PROPERTIES,
      required: ["task", "cwd"],
    },
    agent: "java-coder",
  },
  {
    name: "delegate_db_expert",
    description:
      "Delega diseño de BD, migraciones zero-downtime Flyway/Liquibase, índices, SQL y entidades JPA en infrastructure/persistence al subagente local 'db-expert'.",
    inputSchema: {
      type: "object",
      properties: COMMON_PROPERTIES,
      required: ["task", "cwd"],
    },
    agent: "db-expert",
  },
  {
    name: "delegate_qa",
    description:
      "Delega creación y ejecución de pruebas (JUnit 5, Mockito, AssertJ, Testcontainers, ArchUnit, mvn test) en src/test/** al subagente local 'qa-engineer'.",
    inputSchema: {
      type: "object",
      properties: COMMON_PROPERTIES,
      required: ["task", "cwd"],
    },
    agent: "qa-engineer",
  },
  {
    name: "delegate_auditor",
    description:
      "Delega auditoría estricta en modo SOLO LECTURA (Clean Architecture, SOLID, OWASP Top 10, concurrencia) al subagente local 'auditor-reviewer'.",
    inputSchema: {
      type: "object",
      properties: COMMON_PROPERTIES,
      required: ["task", "cwd"],
    },
    agent: "auditor-reviewer",
  },
  {
    name: "run_java_harness",
    description:
      "Ejecuta el Harness determinista de Clean Architecture, SOLID, OWASP y compilación/tests Maven (costo $0 en tokens LLM, ejecución instantánea).",
    inputSchema: {
      type: "object",
      properties: {
        cwd: {
          type: "string",
          description: "Ruta absoluta del proyecto Java.",
        },
        mode: {
          type: "string",
          enum: ["audit", "compile", "test"],
          description:
            "audit (solo chequeo estático Clean Arch/SOLID/OWASP), compile (+ mvn test-compile), test (+ mvn test).",
        },
      },
      required: ["cwd"],
    },
  },
];

const TOOL_TO_AGENT = Object.fromEntries(
  TOOLS.filter((t) => t.agent).map((t) => [t.name, t.agent])
);

const server = new Server(
  {
    name: "opencode-subagents",
    version: "1.1.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS.map(({ agent, ...schema }) => schema),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  if (name === "run_java_harness") {
    try {
      const out = runJavaHarness({
        cwd: String(args.cwd || ""),
        mode: args.mode ? String(args.mode) : "audit",
      });
      return { content: [{ type: "text", text: out }] };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `Error en run_java_harness: ${err.message}` }],
      };
    }
  }

  const agent = TOOL_TO_AGENT[name];
  if (!agent) {
    return {
      isError: true,
      content: [{ type: "text", text: `Herramienta desconocida: ${name}` }],
    };
  }

  try {
    const output = await runOpenCodeAgent({
      agent,
      task: String(args.task || ""),
      cwd: String(args.cwd || ""),
      files: Array.isArray(args.files) ? args.files : [],
      model: args.model ? String(args.model) : undefined,
      timeoutSeconds:
        typeof args.timeout_seconds === "number" ? args.timeout_seconds : 300,
    });

    return {
      content: [{ type: "text", text: output }],
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Error ejecutando subagente '${agent}': ${err.message}`,
        },
      ],
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
