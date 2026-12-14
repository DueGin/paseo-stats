/// <reference types="node" />
import { homedir } from "node:os";
import { join } from "node:path";

export type LogProvider = "claude" | "codex" | "pi" | "omp" | "kimi" | "dsh";

export const SUPPORTED_PROVIDERS: readonly LogProvider[] = [
  "claude",
  "codex",
  "pi",
  "omp",
  "kimi",
  "dsh",
];

export type LogRoots = Record<LogProvider, string[]>;

// Providers whose usage is read from an append-only line log. DSH keeps a
// snapshot instead, so it has no line parser.
export type LineLogProvider = Exclude<LogProvider, "dsh">;

type Env = Record<string, string | undefined>;

export function resolveLogRoots(
  env: Env = process.env,
  home: string = homedir(),
): LogRoots {
  const claudeDirs = env.CLAUDE_CONFIG_DIR
    ? env.CLAUDE_CONFIG_DIR.split(",").map((dir) => dir.trim())
    : [join(home, ".claude"), join(home, ".config", "claude")];
  const codexHome = env.CODEX_HOME || join(home, ".codex");
  const piDir = env.PI_CODING_AGENT_DIR || join(home, ".pi", "agent");
  const kimiHome = env.KIMI_CODE_HOME || join(home, ".kimi-code");
  const dshHome = env.DSH_HOME || join(home, ".dsh");
  return {
    claude: claudeDirs.filter(Boolean).map((dir) => join(dir, "projects")),
    codex: [join(codexHome, "sessions"), join(codexHome, "archived_sessions")],
    pi: [join(piDir, "sessions")],
    omp: [join(home, ".omp", "agent", "sessions")],
    kimi: [join(kimiHome, "sessions")],
    dsh: [join(dshHome, "storages", "session_projcache", "sessions")],
  };
}

export function resolveDataDir(
  env: Env = process.env,
  home: string = homedir(),
): string {
  const paseoHome = env.PASEO_HOME || join(home, ".paseo");
  return join(paseoHome, "plugin-data", "paseo-stats");
}
