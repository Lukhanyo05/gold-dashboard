/**
 * Small client for the Claude API (Anthropic Messages API), using plain
 * fetch so the backend needs no extra package.
 *
 * Set ANTHROPIC_API_KEY in the environment (Render dashboard, or .env
 * locally). AI_MODEL and AI_FAST_MODEL can override the default models.
 */

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';

export const smartModel = () => process.env.AI_MODEL || 'claude-sonnet-5-5';
export const fastModel = () => process.env.AI_FAST_MODEL || 'claude-haiku-5-5';

export function aiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

/** An error that carries the HTTP status the route should answer with. */
export class AiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ContentBlock {
  type: string;
  text?: string;
  name?: string;
  input?: unknown;
}

async function callClaude(body: Record<string, unknown>): Promise<ContentBlock[]> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) {
    throw new AiError('AI is not set up yet: add ANTHROPIC_API_KEY to the backend settings.', 503);
  }
  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (e) {
    throw new AiError(`Could not reach the AI service: ${(e as Error).message}`, 502);
  }
  const data = (await res.json().catch(() => ({}))) as { content?: ContentBlock[]; error?: { message?: string } };
  if (!res.ok) {
    const msg = data.error?.message ?? res.statusText;
    if (res.status === 401) throw new AiError('The AI key was rejected. Check ANTHROPIC_API_KEY.', 502);
    if (res.status === 429) throw new AiError('The AI service is busy or the usage limit was reached. Try again in a minute.', 429);
    throw new AiError(`AI request failed: ${msg}`, 502);
  }
  return data.content ?? [];
}

/** Plain text answer. */
export async function askText(opts: {
  system: string;
  messages: ChatMessage[];
  model?: string;
  maxTokens?: number;
}): Promise<string> {
  const content = await callClaude({
    model: opts.model ?? smartModel(),
    max_tokens: opts.maxTokens ?? 1200,
    system: opts.system,
    messages: opts.messages,
  });
  return content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim();
}

/**
 * Structured answer: the model must fill in one "tool" whose input follows
 * the given JSON schema, which is far more reliable than asking for JSON text.
 */
export async function askStructured<T>(opts: {
  system: string;
  prompt: string;
  toolName: string;
  toolDescription: string;
  schema: Record<string, unknown>;
  model?: string;
  maxTokens?: number;
}): Promise<T> {
  const content = await callClaude({
    model: opts.model ?? smartModel(),
    max_tokens: opts.maxTokens ?? 2000,
    system: opts.system,
    messages: [{ role: 'user', content: opts.prompt }],
    tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.schema }],
    tool_choice: { type: 'tool', name: opts.toolName },
  });
  const block = content.find((b) => b.type === 'tool_use' && b.name === opts.toolName);
  if (!block?.input) throw new AiError('The AI did not return an answer in the expected shape. Try again.', 502);
  return block.input as T;
}
