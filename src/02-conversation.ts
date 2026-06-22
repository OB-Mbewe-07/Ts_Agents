import * as readline from "readline";
import { LLM_CONFIG } from "./config.js";

type Role = "system" | "user" | "assistant";

interface Message {
  role: Role;
  content: string;
}

interface ChatChoice {
  index: number;
  message: Message;
  finish_reason: string;
}

interface ChatResponse {
  choices: ChatChoice[];
}

async function chat(messages: Message[]): Promise<Message> {
  const response = await fetch(`${LLM_CONFIG.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: LLM_CONFIG.model,
      messages,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as ChatResponse;

  const message = data.choices.at(0)?.message;

  if (!message) {
    throw new Error("The model returned no response.");
  }

  return message;
}

async function main() {
  const history: Message[] = [
    {
      role: "system",
      content:
        "You are a helpful coding assistant. Keep answers short and practical.",
    },
  ];

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log('Agent ready. Type "exit" to quit.\n');

  const askUser = (): void => {
    rl.question("You: ", async (userInput: string) => {
      if (userInput.trim().toLowerCase() === "exit") {
        rl.close();
        return;
      }

      history.push({
        role: "user",
        content: userInput,
      });

      try {
        const reply = await chat(history);

        history.push(reply);

        console.log(`\nAssistant: ${reply.content}\n`);
      } catch (error) {
        if (error instanceof Error) {
          console.error("Error:", error.message);
        } else {
          console.error("Unknown error:", error);
        }
      }

      askUser();
    });
  };

  askUser();
}

main().catch((error) => {
  console.error(error);
});