import { LLM_CONFIG } from "./config.js";

interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatResponse {
  choices: Array<{
    message: Message;
  }>;
}

async function chat(messages: Message[]): Promise<string> {
  const response = await fetch(`${LLM_CONFIG.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: LLM_CONFIG.model,
      messages,
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as ChatResponse;

  return data.choices[0]?.message.content ?? "";
}

// --- Run it ---
const messages: Message[] = [
  {
    role: "system",
    content: "You are a helpful assistant. Be concise.",
  },
  {
    role: "user",
    content: "What is the capital of France?",
  },
];

chat(messages).then(console.log).catch(console.error);
