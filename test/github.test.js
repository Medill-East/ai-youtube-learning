import test from "node:test";
import assert from "node:assert/strict";

import { buildRawUrl, buildRepoPath, parseGitHubRepoUrl } from "../scripts/lib/github.js";

test("parse github repo url", () => {
  const parsed = parseGitHubRepoUrl("https://github.com/example/assets-repo");
  assert.deepEqual(parsed, { owner: "example", repo: "assets-repo" });
});

test("build repo path", () => {
  assert.equal(buildRepoPath("video-learning", "cover.png"), "video-learning/cover.png");
});

test("build raw url", () => {
  const url = buildRawUrl({
    owner: "example",
    repo: "assets-repo",
    branch: "main",
    repoPath: "video-learning/cover.png",
  });
  assert.equal(
    url,
    "https://raw.githubusercontent.com/example/assets-repo/main/video-learning/cover.png"
  );
});
