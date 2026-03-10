import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const libDir = path.dirname(__filename);
const skillRoot = path.dirname(path.dirname(libDir));
const templatePath = path.join(skillRoot, "assets", "markdown-template.md");

function imageSection(label, image) {
  if (!image) {
    return `> ${label} 生成失败`;
  }

  const target = image.rawUrl ?? image.localPath ?? "";
  if (!target) {
    return `> ${label} 缺少可用链接`;
  }

  return `![${label}](${target})`;
}

export async function renderStudyMarkdown({
  title,
  sourceTitle,
  sourceUrl,
  videoId,
  generatedAt,
  cover,
  mindMap,
  infographic,
  blogZh,
}) {
  let template = await fs.readFile(templatePath, "utf8");
  const replacements = {
    "{{title}}": title,
    "{{sourceTitle}}": sourceTitle,
    "{{sourceUrl}}": sourceUrl,
    "{{videoId}}": videoId,
    "{{generatedAt}}": generatedAt,
    "{{coverSection}}": imageSection("封面", cover),
    "{{mindMapSection}}": imageSection("思维导图", mindMap),
    "{{infographicSection}}": imageSection("信息图", infographic),
    "{{blogSection}}": blogZh?.trim() || "> 中文博文未生成",
  };

  for (const [key, value] of Object.entries(replacements)) {
    template = template.replaceAll(key, value);
  }

  return template.endsWith("\n") ? template : `${template}\n`;
}
