import path from "node:path";
import { fileURLToPath } from "node:url";

import { ensureDir, fileExists, readJson, writeJson } from "./fs-utils.js";

const __filename = fileURLToPath(import.meta.url);
const libDir = path.dirname(__filename);
const scriptsDir = path.dirname(libDir);
export const skillRoot = path.dirname(scriptsDir);
export const localDir = path.join(skillRoot, "local");
export const configPath = path.join(localDir, "config.json");
export const browserProfileDir = path.join(localDir, "browser-profile");
export const runsDir = path.join(localDir, "runs");

export function validateConfig(config) {
  const github = config?.github ?? {};
  if (!github.owner || !github.repo || !github.branch || !github.basePath || !github.token) {
    throw new Error("Config is missing required GitHub fields.");
  }
}

export async function hasConfig() {
  return fileExists(configPath);
}

export async function loadConfig() {
  const config = await readJson(configPath);
  validateConfig(config);
  return config;
}

export async function saveConfig(config) {
  validateConfig(config);
  await ensureDir(localDir);
  await writeJson(configPath, config);
}

export function makeDefaultConfig({ owner, repo, branch, basePath, token }) {
  return {
    github: {
      owner,
      repo,
      branch,
      basePath,
      token,
    },
    notebooklm: {
      browserProfileDir,
      headed: true,
      chromeExecutablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
      chromeUserDataDir: "C:/Users/haodo/AppData/Local/Google/Chrome/User Data",
      chromeProfileDirectory: "Default",
    },
    output: {
      timezone: "Asia/Hong_Kong",
    },
  };
}
