import fs from "node:fs/promises";
import path from "node:path";

import { ensureDir, readJson } from "./lib/fs-utils.js";
import { renderStudyMarkdown } from "./lib/markdown.js";

function usage() {
  console.log("Usage: node ./scripts/render-markdown.js <manifest-path> <translated-blog-path> [output-path]");
}

async function main() {
  const manifestPath = process.argv[2];
  const translatedBlogPath = process.argv[3];
  const outputPath = process.argv[4];

  if (!manifestPath || !translatedBlogPath) {
    usage();
    process.exitCode = 1;
    return;
  }

  const manifest = await readJson(manifestPath);
  const blogZh = await fs.readFile(translatedBlogPath, "utf8");
  const markdown = await renderStudyMarkdown({
    title: manifest.title,
    sourceTitle: manifest.sourceTitle,
    sourceUrl: manifest.sourceUrl,
    videoId: manifest.videoId,
    generatedAt: manifest.generatedAt,
    cover: manifest.cover,
    mindMap: manifest.mindMap,
    infographic: manifest.infographic,
    blogZh,
    notes: manifest.notes,
  });

  const finalPath = path.resolve(outputPath || manifest.suggestedMarkdownPath);
  await ensureDir(path.dirname(finalPath));
  await fs.writeFile(finalPath, markdown, "utf8");
  console.log(`Markdown: ${finalPath}`);
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
