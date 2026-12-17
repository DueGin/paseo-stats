import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  dshSessionId,
  dshSessionKey,
  logProviderFor,
  parseDshProjection,
} from "../server/dsh.ts";
import { indexDsh } from "../server/sessions.ts";

const PROMPT_AT = Date.parse("2026-12-11T09:53:06.988Z");
const FILE_AT = Date.parse("2026-12-11T10:00:00.000Z");

function projection(rows) {
  return JSON.stringify({ version: 7, record: { rows } });
}

test("dsh: maps projection totals, model and last prompt time", () => {
  const totals = parseDshProjection(
    projection({
      tokenUsage: {
        val: {
          totals: {
            uncachedInputTokens: 164321,
            outputTokens: 21315,
            cacheReadTokens: 2455552,
            cacheWriteTokens: 0,
          },
        },
      },
      sessionListMetadata: { val: { lastPromptAt: PROMPT_AT } },
      modelSelection: {
        val: {
          lastUsed: { provider: "magpie", model: "auto/deepseek-v4.1-flash" },
        },
      },
    }),
    "fallback",
    FILE_AT,
  );
  assert.deepEqual(totals, {
    input: 164321,
    output: 21315,
    cacheRead: 2455552,
    cacheWrite: 0,
    ts: PROMPT_AT,
    model: "magpie/auto/deepseek-v4.1-flash",
  });
});

test("dsh: falls back to the agent model and the file time", () => {
  const totals = parseDshProjection(
    projection({
      tokenUsage: { val: { totals: { outputTokens: 5 } } },
      sessionListMetadata: { val: {} },
    }),
    "magpie/auto/glm-5.3-flash",
    FILE_AT,
  );
  assert.equal(totals?.model, "magpie/auto/glm-5.3-flash");
  assert.equal(totals?.ts, FILE_AT);
  assert.equal(totals?.output, 5);
  assert.equal(totals?.input, 0);
});

test("dsh: returns null without usable totals", () => {
  assert.equal(parseDshProjection("not json", "m", FILE_AT), null);
  assert.equal(parseDshProjection(projection({}), "m", FILE_AT), null);
  assert.equal(
    parseDshProjection(projection({ tokenUsage: { val: {} } }), "m", FILE_AT),
    null,
  );
});

test("dsh: extracts the DSH session id from the Paseo plugin handle", () => {
  assert.equal(
    dshSessionId(
      `plugin:${JSON.stringify({ version: 1, data: { dshSessionId: "abc" } })}`,
    ),
    "abc",
  );
  assert.equal(dshSessionId("plain-session"), null);
  assert.equal(dshSessionId("plugin:{broken"), null);
  assert.equal(
    dshSessionId(`plugin:${JSON.stringify({ version: 1, data: {} })}`),
    null,
  );
});

test("dsh: routes dsh-pi to the dsh reader and leaves others alone", () => {
  assert.equal(logProviderFor("dsh-pi"), "dsh");
  assert.equal(logProviderFor("claude"), "claude");
  assert.equal(logProviderFor("grok"), null);
});

test("dsh: matches projection files with and without the session- prefix", async () => {
  const root = mkdtempSync(join(tmpdir(), "paseo-stats-dsh-"));
  const bare = "0f283ced-d646-4439-ab62-8ee67ac1280d";
  const prefixed = "189e6f50-867e-4728-8558-719b59d4f5ad";
  writeFileSync(join(root, `${bare}.json`), "{}");
  writeFileSync(join(root, `session-${prefixed}.json`), "{}");
  writeFileSync(join(root, "notes.txt"), "");

  const index = await indexDsh([root]);
  for (const handle of [bare, `session-${bare}`]) {
    const [file] = index.get(dshSessionKey(handle)) ?? [];
    assert.equal(file?.path, join(root, `${bare}.json`));
    assert.equal(file?.session, bare);
  }
  for (const handle of [prefixed, `session-${prefixed}`]) {
    const [file] = index.get(dshSessionKey(handle)) ?? [];
    assert.equal(file?.path, join(root, `session-${prefixed}.json`));
    assert.equal(file?.session, `session-${prefixed}`);
  }
  assert.equal(index.size, 2);
});
