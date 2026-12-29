import { execSync } from "node:child_process";

const MODELS = process.argv.slice(2);
if (MODELS.length === 0) {
  console.error("Usage: node benchmark.mjs model1 model2 ...");
  process.exit(1);
}

const JAVA_PROMPT = `Write a concise, production-ready Java 21 Spring Boot service class \`OrderService\` using constructor injection, a \`record CreateOrderRequest(String customerId, BigDecimal amount)\`, validation that throws \`IllegalArgumentException\` if amount <= 0, and a method \`createOrder\` that saves via \`OrderRepository\`. Output ONLY Java code.`;

const TOOL_SCHEMA = [
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a file from the workspace by path",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative file path" },
        },
        required: ["path"],
      },
    },
  },
];

async function callOllama(model, messages, tools = undefined) {
  const body = {
    model,
    messages,
    stream: false,
    options: {
      temperature: 0.15,
      num_ctx: 16384,
    },
  };
  if (tools) body.tools = tools;

  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

function getOllamaPs() {
  try {
    return execSync("ollama ps", { encoding: "utf8" }).trim();
  } catch (e) {
    return "ollama ps failed";
  }
}

const results = [];

for (const model of MODELS) {
  console.log(`\n=== Benchmarking: ${model} ===`);
  try {
    // 1. Java coding + throughput test
    const codeRes = await callOllama(model, [
      { role: "user", content: JAVA_PROMPT },
    ]);
    const evalTps =
      codeRes.eval_count && codeRes.eval_duration
        ? +(codeRes.eval_count / (codeRes.eval_duration / 1e9)).toFixed(1)
        : 0;
    const promptTps =
      codeRes.prompt_eval_count && codeRes.prompt_eval_duration
        ? +(codeRes.prompt_eval_count / (codeRes.prompt_eval_duration / 1e9)).toFixed(1)
        : 0;

    const psInfo = getOllamaPs();
    const content = codeRes.message?.content || "";
    const hasRecord = /record\s+CreateOrderRequest/.test(content);
    const hasValidation = /IllegalArgumentException/.test(content);
    const hasConstructor = /public\s+OrderService\s*\(/.test(content);

    // 2. Tool calling test
    const toolRes = await callOllama(
      model,
      [
        {
          role: "user",
          content: "Please inspect pom.xml using the read_file tool.",
        },
      ],
      TOOL_SCHEMA
    );
    const toolCalls = toolRes.message?.tool_calls || [];
    const validToolCall =
      toolCalls.length > 0 &&
      toolCalls[0]?.function?.name === "read_file" &&
      String(toolCalls[0]?.function?.arguments?.path || "").includes("pom.xml");

    const row = {
      model,
      gen_tok_s: evalTps,
      prompt_tok_s: promptTps,
      java_checks: `${[hasRecord, hasValidation, hasConstructor].filter(Boolean).length}/3`,
      tool_calling: validToolCall ? "PASS" : "FAIL",
      ps_line: psInfo.split(/\r?\n/).find((l) => l.includes(model.split(":")[0])) || psInfo,
    };
    results.push(row);
    console.log(JSON.stringify(row, null, 2));
  } catch (err) {
    console.error(`Error benchmarking ${model}:`, err.message);
    results.push({ model, error: err.message });
  }
}

console.log("\n=== SUMMARY TABLE ===");
console.table(results);
