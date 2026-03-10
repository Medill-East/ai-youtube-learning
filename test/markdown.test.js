import test from "node:test";
import assert from "node:assert/strict";

import { renderStudyMarkdown } from "../scripts/lib/markdown.js";

test("render study markdown with links", async () => {
  const markdown = await renderStudyMarkdown({
    title: "Test Title",
    sourceTitle: "Source Title",
    sourceUrl: "https://example.com/video",
    videoId: "abc123",
    generatedAt: "2026-03-07T12:00:00.000Z",
    cover: { rawUrl: "https://example.com/cover.png" },
    mindMap: { rawUrl: "https://example.com/mind.png" },
    infographic: { rawUrl: "https://example.com/info.png" },
    blogZh: "这是中文博文。",
  });

  assert.match(markdown, /#### Test Title/);
  assert.match(markdown, /!\[封面\]\(https:\/\/example.com\/cover.png\)/);
  assert.match(markdown, /这是中文博文。/);
  assert.doesNotMatch(markdown, /##### 备注/);
});
