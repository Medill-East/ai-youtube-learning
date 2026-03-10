import path from "node:path";

import { browserProfileDir, hasConfig, loadConfig, runsDir } from "./lib/config.js";
import { ensureDir, writeJson } from "./lib/fs-utils.js";
import { buildRawUrl, buildRepoPath, uploadFileToGitHub } from "./lib/github.js";
import { captureYouTubeCover, collectNotebookLmArtifacts, writeBlogEnglish } from "./lib/notebooklm.js";
import { buildRunId, parseYouTubeUrl } from "./lib/youtube.js";

function usage() {
  console.log("Usage: node ./scripts/study.js <youtube-url>");
}

async function maybeRunSetup() {
  if (await hasConfig()) {
    return;
  }

  console.log("No local/config.json found. Running first-time setup.");
  const { runSetup } = await import("./setup.js");
  await runSetup();
}

async function uploadArtifact(config, artifactFile, repoFileName) {
  try {
    const repoPath = buildRepoPath(config.github.basePath, repoFileName);
    const uploaded = await uploadFileToGitHub({
      owner: config.github.owner,
      repo: config.github.repo,
      branch: config.github.branch,
      token: config.github.token,
      repoPath,
      filePath: artifactFile,
      commitMessage: `Add study asset ${repoFileName}`,
    });
    return {
      localPath: artifactFile,
      repoPath,
      rawUrl: uploaded.rawUrl,
    };
  } catch (error) {
    return {
      localPath: artifactFile,
      rawUrl: "",
      error: error.message,
    };
  }
}

async function main() {
  const youtubeUrl = process.argv[2];
  if (!youtubeUrl) {
    usage();
    process.exitCode = 1;
    return;
  }

  await maybeRunSetup();
  const config = await loadConfig();
  const video = parseYouTubeUrl(youtubeUrl);
  const runId = buildRunId(video.videoId);
  const runDir = path.join(runsDir, runId);
  await ensureDir(runDir);

  const coverFile = path.join(runDir, "cover.png");
  const coverResult = await captureYouTubeCover({
    youtubeUrl: video.normalizedUrl,
    outputFile: coverFile,
    userDataDir: browserProfileDir,
    executablePath: config.notebooklm.chromeExecutablePath,
    profileDirectory: config.notebooklm.chromeProfileDirectory,
    sourceUserDataDir: config.notebooklm.chromeUserDataDir,
  });

  console.log("NotebookLM automation is starting in a visible browser window. Keep the browser open during the run.");

  const notebookResult = await collectNotebookLmArtifacts({
    youtubeUrl: video.normalizedUrl,
    outputDir: runDir,
    userDataDir: browserProfileDir,
    executablePath: config.notebooklm.chromeExecutablePath,
    profileDirectory: config.notebooklm.chromeProfileDirectory,
    sourceUserDataDir: config.notebooklm.chromeUserDataDir,
  });

  const cover = await uploadArtifact(config, coverFile, `${runId}-cover.png`);
  const notes = [...(notebookResult.notes ?? [])];
  if (cover.error) {
    notes.push(`Cover upload failed: ${cover.error}`);
  }

  let mindMap = null;
  if (notebookResult.artifacts.mindMap?.path) {
    mindMap = await uploadArtifact(config, notebookResult.artifacts.mindMap.path, `${runId}-mind-map.png`);
    if (mindMap.error) {
      notes.push(`Mind map upload failed: ${mindMap.error}`);
    }
  } else {
    notes.push("Mind map is unavailable.");
  }

  let infographic = null;
  if (notebookResult.artifacts.infographic?.path) {
    infographic = await uploadArtifact(
      config,
      notebookResult.artifacts.infographic.path,
      `${runId}-infographic.png`
    );
    if (infographic.error) {
      notes.push(`Infographic upload failed: ${infographic.error}`);
    }
  } else {
    notes.push("Infographic is unavailable.");
  }

  const blogEnglishPath = path.join(runDir, "blog-en.md");
  await writeBlogEnglish(blogEnglishPath, notebookResult.blogEnglish || "");

  const manifest = {
    runId,
    title: coverResult.title || `YouTube Study ${video.videoId}`,
    sourceTitle: coverResult.title || `YouTube Study ${video.videoId}`,
    sourceUrl: video.normalizedUrl,
    videoId: video.videoId,
    generatedAt: new Date().toISOString(),
    cover,
    mindMap,
    infographic,
    blogEnglishPath,
    blogEnglish: notebookResult.blogEnglish || "",
    notes,
    suggestedMarkdownPath: path.resolve(process.cwd(), `${runId}.md`),
    rawUrlPreview: {
      cover:
        cover.rawUrl ||
        buildRawUrl({
          owner: config.github.owner,
          repo: config.github.repo,
          branch: config.github.branch,
          repoPath: buildRepoPath(config.github.basePath, `${runId}-cover.png`),
        }),
    },
  };

  const manifestPath = path.join(runDir, "manifest.json");
  await writeJson(manifestPath, manifest);

  console.log(`Manifest: ${manifestPath}`);
  console.log(`English blog: ${blogEnglishPath}`);
  console.log("Translate the English blog to Chinese, then run:");
  console.log(`node ./scripts/render-markdown.js "${manifestPath}" "<translated-blog-path>"`);
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
