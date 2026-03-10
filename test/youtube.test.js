import test from "node:test";
import assert from "node:assert/strict";

import { buildRunId, parseYouTubeUrl } from "../scripts/lib/youtube.js";

test("parse watch url", () => {
  const parsed = parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(parsed.videoId, "dQw4w9WgXcQ");
  assert.equal(parsed.normalizedUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
});

test("parse short url", () => {
  const parsed = parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ");
  assert.equal(parsed.videoId, "dQw4w9WgXcQ");
});

test("build run id", () => {
  const id = buildRunId("abc123", new Date("2026-03-07T10:00:00Z"));
  assert.equal(id, "2026-03-07-abc123");
});
