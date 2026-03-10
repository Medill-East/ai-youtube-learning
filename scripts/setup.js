import path from "node:path";
import { fileURLToPath } from "node:url";

import { promptLine } from "./lib/browser.js";
import { makeDefaultConfig, saveConfig } from "./lib/config.js";
import { parseGitHubRepoUrl } from "./lib/github.js";

export async function runSetup() {
  const repoUrl = await promptLine("GitHub image-host repository URL: ");
  const { owner, repo } = parseGitHubRepoUrl(repoUrl);
  const branch = (await promptLine("Branch [main]: ")) || "main";
  const basePath = (await promptLine("Upload directory [video-learning]: ")) || "video-learning";
  const token = await promptLine("GitHub PAT (repo contents write access): ");

  if (!token) {
    throw new Error("GitHub PAT is required.");
  }

  const config = makeDefaultConfig({
    owner,
    repo,
    branch,
    basePath,
    token,
  });

  await saveConfig(config);
  console.log("Saved local config to local/config.json");
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const thisPath = fileURLToPath(import.meta.url);

if (entryPath && entryPath === thisPath) {
  runSetup().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
