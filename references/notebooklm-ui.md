# NotebookLM UI Notes

Use this file only when the default automation needs adjustment.

## Stable Intent

- Open `https://notebooklm.google.com/`
- Reuse an existing logged-in Google session when possible
- Create a fresh notebook
- Add one YouTube URL as a source
- Open `Studio`
- Generate and save:
  - Mind map
  - Infographic
  - Blog-style report in English

## Browser Session Rule

- The local Playwright profile under `local/browser-profile` is now the primary session store.
- The system Chrome profile is used only as a first-run bootstrap if the local profile does not exist yet.
- After the first successful manual login in the skill browser, later runs should keep reusing that local profile instead of recopying Chrome state every time.

## Current Selector Strategy

The script now mixes structural selectors with bilingual text hints. That is more reliable than relying on visible text alone because the current NotebookLM UI can switch between English and Chinese and some controls expose labels only through `aria-label`.

Selectors in active use:

- Notebook creation:
  - text hints: `Create new`, `Create new notebook`, `New notebook`, `新建笔记本`
- Source import:
  - open dialog: `button.upload-button`
  - fallback: `button[aria-label*='upload']`, `button[aria-label*='Upload']`, `button[aria-label*='上传']`
  - URL input: `textarea[formcontrolname='urls']`
- Studio tab:
  - text hints: `Studio`, `工作室`
- Artifact creation cards:
  - `.create-artifact-button-container`
  - labels matched from `innerText`, `textContent`, `aria-label`, `title`
- Generated artifact cards:
  - `button.artifact-stretched-button`
- Artifact viewer controls:
  - direct download / export buttons first
  - then `More / 更多` menu
  - if no download event is produced, capture the opened viewer as fallback
- Report dialog:
  - overlay roots: `.cdk-overlay-pane.customization-dialog-panel`, `.cdk-overlay-pane`
  - subtype buttons: `button.primary-action-button`
  - generate button: `button.generate-button`
- Report extraction:
  - replies: `.to-user-container .message-text-content`
  - use `textContent`, not `innerText`

## Cover Capture Rule

The cover image is no longer a full-page screenshot. The script:

- opens the YouTube page
- seeks the player to about `1s`
- pauses the video
- hovers the player so the title and controls are visible
- screenshots `#movie_player`

This is intended to produce a frame closer to a "player cover" than the raw YouTube thumbnail.

## Recovery

- If automatic artifact creation fails, manually create the artifact in the opened browser window and return to the terminal.
- If artifact download fails but the viewer opens correctly, confirm whether the fallback screenshot is acceptable before changing selectors again.
- If the report subtype dialog changes, inspect the latest overlay first; do not assume the first visible dialog is the active one.
- For report extraction failures, use the browser's copy button if visible; otherwise copy the report manually and save it into `blog-en.md`.
