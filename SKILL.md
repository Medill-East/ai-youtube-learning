---
name: youtube-notebooklm-study
description: Generate a Chinese Markdown learning note from a YouTube video by automating NotebookLM, capturing the YouTube page cover, uploading images to a GitHub image-host repo, and assembling the final Markdown. Use when Codex is given a YouTube link and needs to produce a reusable study note with cover image, mind map, infographic, and translated Chinese blog content.
---

# YouTube NotebookLM Study

Use this skill when the user gives a YouTube URL and wants a finished Markdown learning note.

## Workflow

1. Install dependencies once from the skill folder with `npm install`.
2. On first use, run `node ./scripts/setup.js` if `local/config.json` does not exist.
3. Run `node ./scripts/study.js "<youtube-url>"`.
4. Read the generated `blog-en.md` or the `blogEnglish` field in the manifest JSON.
5. Translate the English blog to Chinese in Markdown form.
6. Write the translated blog to a temporary file.
7. Run `node ./scripts/render-markdown.js "<manifest-path>" "<translated-blog-path>"`.
8. Return the final Markdown path to the user and summarize any failed artifacts.

## Operating Rules

- Keep the browser visible. NotebookLM is more reliable in headed mode.
- Reuse the persistent browser profile in `local/browser-profile`.
- If Google login is required, complete it manually in the opened browser, then return to the terminal and press Enter.
- If NotebookLM UI automation drifts, let the script fall back to manual confirmation prompts instead of abandoning the run.
- If an artifact cannot be generated, still produce the final Markdown and mark the missing section clearly.
- Treat GitHub PAT and local config as sensitive. Do not print the token back to the user.

## Files

- Use [references/notebooklm-ui.md](./references/notebooklm-ui.md) when adjusting selectors or recovery steps.
- Use [assets/markdown-template.md](./assets/markdown-template.md) as the final note template.
- Main entrypoints:
  - `node ./scripts/setup.js`
  - `node ./scripts/study.js "<youtube-url>"`
  - `node ./scripts/render-markdown.js "<manifest-path>" "<translated-blog-path>"`

## Outputs

- `local/runs/<date>-<videoId>/manifest.json`
- `local/runs/<date>-<videoId>/blog-en.md`
- `<cwd>/<date>-<videoId>.md` by default, unless `--output` is passed to `render-markdown.js`

## Recovery

- If Playwright reports that Chromium is missing, run `npx playwright install chromium` from the skill folder.
- If GitHub upload fails, keep the local image path in the manifest and render Markdown with a failure note.
- If NotebookLM generates the report but extraction fails, copy the report text manually from the browser and place it into `blog-en.md`, then continue with `render-markdown.js`.
