import { chatTurn } from "./api";
import type { ChatMessage } from "./types";

type Block = { type: string; [k: string]: unknown };

export type ToolName =
  | "generate_plan"
  | "build_shopping_list"
  | "add_to_shopping_list"
  | "remove_from_shopping_list"
  | "find_my_product"
  | "search_catalogue"
  | "remember_product"
  | "add_to_basket"
  | "get_basket";

export interface AgentHandlers {
  /** Fresh context each turn (plan/list/basket may have changed). */
  getContext: () => Record<string, unknown>;
  /** Render a chunk of assistant prose. */
  onAssistantText: (text: string) => void;
  /** A tool call is starting — return a handle id you can update on finish. */
  onToolStart: (tool: ToolName, input: unknown) => string;
  onToolFinish: (id: string, ok: boolean, summary: string) => void;
  /** Execute a tool and return a JSON-serialisable result for the model. */
  executeTool: (tool: ToolName, input: unknown) => Promise<{ ok: boolean; summary: string; data: unknown }>;
}

const MAX_STEPS = 8;

/**
 * Run the agentic loop until Claude stops requesting tools (or we hit the step
 * cap). `messages` is the running Anthropic-format conversation; the updated
 * array is returned so the caller can persist it for the next user turn.
 */
export async function runAgent(messages: ChatMessage[], h: AgentHandlers): Promise<ChatMessage[]> {
  let convo = messages;

  for (let step = 0; step < MAX_STEPS; step++) {
    const turn = await chatTurn(convo, h.getContext());
    const blocks = (turn.content ?? []) as Block[];

    const text = blocks
      .filter((b) => b.type === "text")
      .map((b) => (b as { text?: string }).text ?? "")
      .join("")
      .trim();
    if (text) h.onAssistantText(text);

    convo = [...convo, { role: "assistant", content: blocks }];

    const toolUses = blocks.filter((b) => b.type === "tool_use") as unknown as Array<{
      id: string;
      name: ToolName;
      input: unknown;
    }>;
    if (turn.stop_reason !== "tool_use" || toolUses.length === 0) break;

    const toolResults: Block[] = [];
    for (const tu of toolUses) {
      const handle = h.onToolStart(tu.name, tu.input);
      try {
        const result = await h.executeTool(tu.name, tu.input);
        h.onToolFinish(handle, result.ok, result.summary);
        toolResults.push({
          type: "tool_result",
          tool_use_id: tu.id,
          content: JSON.stringify(result.data ?? { ok: result.ok }),
          is_error: !result.ok,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        h.onToolFinish(handle, false, msg);
        toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: JSON.stringify({ error: msg }), is_error: true });
      }
    }

    convo = [...convo, { role: "user", content: toolResults }];
  }

  return convo;
}
