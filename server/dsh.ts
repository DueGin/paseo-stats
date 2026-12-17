import { SUPPORTED_PROVIDERS, type LogProvider } from "./paths.ts";

// Paseo's DeepSeek Harness provider id. DSH writes its own projection cache
// instead of a provider session log, so it gets a dedicated reader.
export const DSH_PROVIDER = "dsh-pi";

export interface DshTotals {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  ts: number;
  model: string;
}

export function isDshProvider(provider: string): boolean {
  return provider === DSH_PROVIDER;
}

export function logProviderFor(provider: string): LogProvider | null {
  if (provider === DSH_PROVIDER) return "dsh";
  return (SUPPORTED_PROVIDERS as readonly string[]).includes(provider)
    ? (provider as LogProvider)
    : null;
}

// DSH has named projection files both `<uuid>.json` and
// `session-<uuid>.json`, so lookups compare the id without that prefix.
export function dshSessionKey(id: string): string {
  return id.startsWith("session-") ? id.slice("session-".length) : id;
}

// Paseo stores a plugin provider's native session handle as
// `plugin:{"version":1,"data":{"dshSessionId":"…"}}`.
export function dshSessionId(sessionId: string): string | null {
  const match = /^plugin:(\{[\s\S]*\})$/.exec(sessionId);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
      data?: { dshSessionId?: unknown };
    };
    const id = parsed.data?.dshSessionId;
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

function positive(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

// <DSH_HOME>/storages/session_projcache/sessions/<session>.json holds one
// session projection. Usage is cumulative, so the collector stores the totals
// it has already read and records only the difference on the next sync.
export function parseDshProjection(
  raw: string,
  fallbackModel: string,
  fallbackTs: number,
): DshTotals | null {
  let rows: Record<string, { val?: unknown }> | undefined;
  try {
    const parsed = JSON.parse(raw) as {
      record?: { rows?: Record<string, { val?: unknown }> };
    };
    rows = parsed.record?.rows;
  } catch {
    return null;
  }
  if (!rows) return null;
  const totals = (
    rows.tokenUsage?.val as
      | {
          totals?: {
            uncachedInputTokens?: unknown;
            outputTokens?: unknown;
            cacheReadTokens?: unknown;
            cacheWriteTokens?: unknown;
          };
        }
      | undefined
  )?.totals;
  if (!totals) return null;
  const lastUsed = (
    rows.modelSelection?.val as
      { lastUsed?: { provider?: unknown; model?: unknown } } | undefined
  )?.lastUsed;
  const model =
    typeof lastUsed?.provider === "string" &&
    typeof lastUsed?.model === "string"
      ? `${lastUsed.provider}/${lastUsed.model}`
      : fallbackModel;
  const lastPromptAt = positive(
    (rows.sessionListMetadata?.val as { lastPromptAt?: unknown } | undefined)
      ?.lastPromptAt,
  );
  return {
    input: positive(totals.uncachedInputTokens),
    output: positive(totals.outputTokens),
    cacheRead: positive(totals.cacheReadTokens),
    cacheWrite: positive(totals.cacheWriteTokens),
    ts: lastPromptAt > 0 ? lastPromptAt : fallbackTs,
    model,
  };
}
