// Minimal OpenAI Responses API client with a function-calling loop.
// Kept dependency-free (plain fetch) so it runs on Deno and is testable on Node.

export type InputItem =
  | { role: "user" | "assistant" | "developer"; content: string }
  | { type: "function_call_output"; call_id: string; output: string }
  | Record<string, unknown>; // raw output items echoed back (function_call, reasoning)

export type ToolExecutor = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export type AgentResult = {
  text: string;
  usage: { input_tokens: number; output_tokens: number };
  toolCalls: { name: string; args: Record<string, unknown>; result: unknown }[];
};

export class OpenAIError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function runAgent(opts: {
  apiKey: string;
  model: string;
  instructions: string;
  input: InputItem[];
  tools: readonly unknown[];
  execute: ToolExecutor;
  maxTurns?: number;
  maxOutputTokens?: number;
  user?: string;            // stable hashed user id for abuse monitoring
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<AgentResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const input: InputItem[] = [...opts.input];
  const usage = { input_tokens: 0, output_tokens: 0 };
  const toolCalls: AgentResult["toolCalls"] = [];
  const maxTurns = opts.maxTurns ?? 4;

  for (let turn = 0; turn < maxTurns; turn++) {
    const lastTurn = turn === maxTurns - 1;
    const res = await doFetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000),
      body: JSON.stringify({
        model: opts.model,
        instructions: opts.instructions,
        input,
        tools: opts.tools,
        tool_choice: lastTurn ? "none" : "auto",   // force a text answer on the final turn
        max_output_tokens: opts.maxOutputTokens ?? 800,
        store: false,
        include: ["reasoning.encrypted_content"],  // lets reasoning items round-trip with store:false
        safety_identifier: opts.user,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new OpenAIError(res.status, `OpenAI ${res.status}: ${body.slice(0, 500)}`);
    }
    const data = await res.json() as {
      output?: Record<string, unknown>[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    usage.input_tokens += data.usage?.input_tokens ?? 0;
    usage.output_tokens += data.usage?.output_tokens ?? 0;

    const output = data.output ?? [];
    const calls = output.filter((o) => o.type === "function_call");
    if (calls.length === 0) {
      return { text: extractText(output), usage, toolCalls };
    }

    // Echo every output item (reasoning + function_call) back, then append results.
    input.push(...output);
    for (const call of calls) {
      let args: Record<string, unknown> = {};
      let result: unknown;
      try {
        args = JSON.parse(String(call.arguments ?? "{}"));
        result = await opts.execute(String(call.name), args);
      } catch (err) {
        result = { error: err instanceof Error ? err.message : String(err) };
      }
      toolCalls.push({ name: String(call.name), args, result });
      input.push({ type: "function_call_output", call_id: String(call.call_id), output: JSON.stringify(result) });
    }
  }
  return { text: "", usage, toolCalls };
}

export function extractText(output: Record<string, unknown>[]): string {
  const parts: string[] = [];
  for (const item of output) {
    if (item.type !== "message") continue;
    for (const c of (item.content as { type: string; text?: string }[] | undefined) ?? []) {
      if (c.type === "output_text" && c.text) parts.push(c.text);
    }
  }
  return parts.join("\n").trim();
}
