import { LLM_CONFIG } from "./config.js";
import * as fs from "fs";

// ─── Types ───────────────────────────────────────────────────────────────────

interface TextMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ToolCallMessage {
  role: "assistant";
  content: null;
  tool_calls: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

interface ToolResultMessage {
  role: "tool";
  tool_call_id: string;
  content: string;
}

type Message = TextMessage | ToolCallMessage | ToolResultMessage;

interface ChatChoice {
  message: Message;
  finish_reason: string;
}

interface ChatResponse {
  choices: Array<{
    message: Message;
    finish_reason: string;
  }>;
}

// ─── Tool definitions (sent to the model) ────────────────────────────────────

const tools = [
  {
    type: "function",
    function: {
      name: "calculate",
      description: "Evaluate a mathematical expression and return the result.",
      parameters: {
        type: "object",
        properties: {
          expression: {
            type: "string",
            description: "A math expression, e.g. '(12 * 4) + 7'",
          },
        },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_current_time",
      description: "Returns the current date and time.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Returns the current weather for a city.",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string", description: "The city to get weather for." },
        },
        required: ["city"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the contents of a file at a given path.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Absolute or relative file path",
          },
        },
        required: ["path"],
      },
    },
  },
];

// ─── Actual tool implementations ─────────────────────────────────────────────

function calculate(expression: string): string {
  try {
    // NOTE: eval() is fine for a workshop. In production, use a safe math parser.
    const result = Function(`"use strict"; return (${expression})`)();
    return String(result);
  } catch {
    return "Error: invalid expression";
  }
}

function get_current_time(): string {
  return new Date().toISOString();
}

function get_weather(city: string): string {
  const weather = {
    "Cape Town": { temperature: 18, condition: "Sunny" },
    Johannesburg: { temperature: 12, condition: "Cloudy" },
    Pretoria: { temperature: 20, condition: "Partly Cloudy" },
  };

  const result = weather[city as keyof typeof weather] ?? {
    temperature: 25,
    condition: "Unknown",
  };

  return JSON.stringify({ city, ...result });
}

function read_file(path: string): string {
  try {
    return fs.readFileSync(path, "utf-8");
  } catch {
    return `Error: could not read file at ${path}`;
  }
}

function callTool(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case "calculate":
      return calculate(args.expression as string);

    case "get_current_time":
      return get_current_time();

    case "get_weather":
      return get_weather(args.city as string);

    case "read_file":
      return read_file(args.path as string);

    default:
      return `Unknown tool: ${name}`;
  }
}

// ─── Agent loop with tool support ────────────────────────────────────────────

async function runAgent(userMessage: string): Promise<void> {
  const messages: Message[] = [
    {
      role: "system",
      content: "You are a helpful assistant. Use tools when appropriate.",
    },
    { role: "user", content: userMessage },
  ];

  console.log(`\nUser: ${userMessage}\n`);

  // Loop until the model stops calling tools
  while (true) {
    const response = await fetch(`${LLM_CONFIG.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: LLM_CONFIG.model,
        messages,
        tools,
        tool_choice: "auto",
      }),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = (await response.json()) as ChatResponse;

    const choice = data.choices[0] ?? {
      message: {
        role: "assistant",
        content: "Error: model returned no choices.",
      },
      finish_reason: "error",
    };

    // Append model's response to history
    messages.push(choice.message);

    if (choice.finish_reason === "tool_calls") {
      // Model wants to call tools
      const toolCallMsg = choice.message as ToolCallMessage;

      for (const toolCall of toolCallMsg.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments) as Record<
          string,
          unknown
        >;
        const result = callTool(toolCall.function.name, args);

        console.log(
          `[Tool] ${toolCall.function.name}(${JSON.stringify(args)}) → ${result}`,
        );

        // Feed result back to model
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
      }
      // Continue the loop — model will process tool results and either
      // call more tools or give a final answer
    } else {
      // Model gave a final text answer
      const textMsg = choice.message as TextMessage;
      console.log(`\nAssistant: ${textMsg.content}\n`);
      break;
    }
  }
}

// ─── Test it ─────────────────────────────────────────────────────────────────

(async () => {
  await runAgent("Read the file package.json and tell me what version of TypeScript we're using.");
})();
