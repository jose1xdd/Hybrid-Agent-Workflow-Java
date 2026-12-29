import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { spawn } from "node:child_process";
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

const MAX_CONCURRENT = Math.max(
  1,
  parseInt(process.env.OPENCODE_MAX_CONCURRENT || "2", 10) || 2
);

const MAX_OUTPUT_CHARS = parseInt(
  process.env.OPENCODE_MAX_OUTPUT_CHARS || "16000",
  10
);

// Semaphore to protect the 16 GB VRAM budget (max 2 parallel local subagents by default)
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

      // Handle common OpenCode JSON event structures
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
  try {
    return await new Promise((resolve, reject) => {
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
  } finally {
    vramSemaphore.release();
  }
}

const COMMON_PROPERTIES = {
  task: {
    type: "string",
    description:
      "Instrucción clara y acotada para el subagente local. Incluye criterios de éxito y archivos relevantes.",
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
      "Opcional: sobrescribir el modelo en formato provider/model (por defecto usa el configurado en el agente).",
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
      "Delega implementación o refactorización de código Java (Java 21, Spring Boot, Maven/Gradle, DTOs, servicios, repositorios) al subagente local 'java-coder' en OpenCode (costo $0 en tokens de nube).",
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
      "Delega diseño de bases de datos, migraciones Flyway/Liquibase, índices, optimización de consultas SQL y detección de N+1 en JPA/Hibernate al subagente local 'db-expert' en OpenCode.",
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
      "Delega creación y ejecución de pruebas unitarias y de integración (JUnit 5, Mockito, AssertJ, Testcontainers, mvn/gradle test) al subagente local 'qa-engineer' en OpenCode.",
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
      "Delega auditoría y revisión de código en modo SOLO LECTURA (OWASP, seguridad, SOLID, concurrencia, null-safety, revisión de diffs) al subagente local 'auditor-reviewer' en OpenCode.",
    inputSchema: {
      type: "object",
      properties: COMMON_PROPERTIES,
      required: ["task", "cwd"],
    },
    agent: "auditor-reviewer",
  },
];

const TOOL_TO_AGENT = Object.fromEntries(TOOLS.map((t) => [t.name, t.agent]));

const server = new Server(
  {
    name: "opencode-subagents",
    version: "1.0.0",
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
