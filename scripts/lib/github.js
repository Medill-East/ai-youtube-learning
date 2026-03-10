import fs from "node:fs/promises";
import path from "node:path";

function trimGitSuffix(value) {
  return value.replace(/\.git$/i, "");
}

export function parseGitHubRepoUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Expected a valid GitHub repository URL.");
  }

  if (url.hostname !== "github.com") {
    throw new Error("GitHub repository URL must use github.com.");
  }

  const parts = trimGitSuffix(url.pathname).split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error("GitHub repository URL must include owner and repo.");
  }

  return {
    owner: parts[0],
    repo: parts[1],
  };
}

export function buildRepoPath(basePath, fileName) {
  const safeBase = String(basePath ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return safeBase ? `${safeBase}/${fileName}` : fileName;
}

export function buildRawUrl({ owner, repo, branch, repoPath }) {
  const cleanPath = repoPath.replace(/^\/+/, "");
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
}

export async function uploadFileToGitHub({
  owner,
  repo,
  branch,
  token,
  repoPath,
  filePath,
  commitMessage,
}) {
  const content = await fs.readFile(filePath);
  const endpoint = `https://api.github.com/repos/${owner}/${repo}/contents/${repoPath}`;
  const baseHeaders = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "youtube-notebooklm-study",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  let sha;
  const existingResponse = await fetch(`${endpoint}?ref=${encodeURIComponent(branch)}`, {
    headers: baseHeaders,
  });
  if (existingResponse.ok) {
    const existingJson = await existingResponse.json();
    sha = existingJson.sha;
  } else if (existingResponse.status !== 404) {
    const body = await existingResponse.text();
    throw new Error(`GitHub preflight failed (${existingResponse.status}): ${body}`);
  }

  const response = await fetch(endpoint, {
    method: "PUT",
    headers: baseHeaders,
    body: JSON.stringify({
      message: commitMessage,
      branch,
      content: content.toString("base64"),
      sha,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub upload failed (${response.status}): ${body}`);
  }

  const json = await response.json();
  return {
    repoPath,
    rawUrl: buildRawUrl({ owner, repo, branch, repoPath }),
    apiUrl: json.content?.url ?? endpoint,
    sha: json.content?.sha ?? "",
    fileName: path.basename(filePath),
  };
}
