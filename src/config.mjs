import { mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export const DEFAULT_URL = "https://toolgate.scribase.com";

function configPath() {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "toolgate", "config.json");
}

function readFile() {
  try {
    return JSON.parse(readFileSync(configPath(), "utf8"));
  } catch {
    return {};
  }
}

/** Env wins over the config file. Never logs the key. */
export function loadConfig() {
  const file = readFile();
  return {
    url: (process.env.TOOLGATE_URL || file.url || DEFAULT_URL).replace(/\/+$/, ""),
    key: process.env.TOOLGATE_KEY || file.key || null,
    path: configPath(),
  };
}

export function saveConfig(next) {
  const path = configPath();
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const merged = { ...readFile(), ...next };
  writeFileSync(path, JSON.stringify(merged, null, 2) + "\n", { mode: 0o600 });
  chmodSync(path, 0o600);
  return path;
}
