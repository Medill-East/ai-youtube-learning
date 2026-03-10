import fs from "node:fs/promises";
import path from "node:path";

import { chromium } from "playwright";

import { launchPersistentBrowser, pageContainsText } from "./browser.js";

const STRINGS = {
  signIn: ["Sign in", "\u767b\u5f55"],
  createNotebook: [
    "Create new",
    "Create new notebook",
    "New notebook",
    "\u65b0\u5efa\u7b14\u8bb0\u672c",
  ],
  addSourceDialog: ["Add source", "Add sources", "\u6dfb\u52a0\u6765\u6e90", "\u4e0a\u4f20\u6765\u6e90"],
  websiteSource: ["Website", "YouTube", "Link", "\u7f51\u7ad9", "\u89c6\u9891", "\u94fe\u63a5"],
  studio: ["Studio", "\u5de5\u4f5c\u5ba4"],
  mindMap: ["Mind map", "Mind maps", "\u601d\u7ef4\u5bfc\u56fe"],
  infographic: ["Infographic", "\u4fe1\u606f\u56fe"],
  report: ["Report", "\u62a5\u544a"],
  createReport: ["Create report", "\u521b\u5efa\u62a5\u544a"],
  blog: ["Blog", "Blog post", "\u535a\u6587"],
  generate: ["Generate", "\u751f\u6210"],
  download: ["Download", "Export", "\u4e0b\u8f7d", "\u5bfc\u51fa"],
  more: ["More", "\u66f4\u591a"],
  sourceReady: ["1 source", "\u6765\u6e90"],
};
const COVER_TIMESTAMP_SECONDS = 1.4;
const COVER_VIEWPORT = { width: 1920, height: 1080 };

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

async function bodyText(page) {
  return page.evaluate(() => document.body?.innerText || "");
}

async function waitForCondition(check, { timeoutMs = 60000, intervalMs = 500, errorMessage } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      return true;
    }
    await sleep(intervalMs);
  }

  if (errorMessage) {
    throw new Error(errorMessage);
  }

  return false;
}

async function clickElementByHints(page, hints, options = {}) {
  return page.evaluate(
    ({ hints: rawHints, selectors, preferLast }) => {
      const hints = rawHints.map((hint) => String(hint || "").toLowerCase());
      const roots = selectors?.length
        ? selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector)))
        : [document];
      const searchRoots = preferLast ? roots.reverse() : roots;

      const candidates = [];
      for (const root of searchRoots) {
        candidates.push(...Array.from(root.querySelectorAll("button, [role='button'], a, div[role='tab']")));
      }

      const match = candidates.find((element) => {
        const text = [
          element.innerText,
          element.textContent,
          element.getAttribute("aria-label"),
          element.getAttribute("title"),
        ]
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();

        return hints.some((hint) => text.includes(hint));
      });

      if (!match) {
        return false;
      }

      match.scrollIntoView({ block: "center", inline: "center" });
      match.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      match.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      match.click();
      return true;
    },
    {
      hints,
      selectors: options.selectors ?? null,
      preferLast: options.preferLast ?? false,
    }
  );
}

async function countVisibleBySelector(page, selector) {
  return page.locator(selector).count();
}

async function getNotebookPage(context) {
  const pages = context.pages();
  const preferredPage = pages.find((page) => {
    const url = page.url();
    return url.includes("notebooklm.google.com") || url.includes("accounts.google.com");
  });

  if (preferredPage) {
    return preferredPage;
  }

  const page = await context.newPage();
  await page.goto("https://notebooklm.google.com/", { waitUntil: "domcontentloaded" });
  return page;
}

async function ensureAuthenticated(page) {
  await page.bringToFront().catch(() => {});
  await page.goto("https://notebooklm.google.com/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});

  const currentUrl = page.url();
  const signInMatches = await Promise.all(
    STRINGS.signIn.map((text) => pageContainsText(page, text).catch(() => false))
  );
  const needsLogin =
    currentUrl.includes("accounts.google.com") ||
    signInMatches.some(Boolean);

  if (!needsLogin) {
    return;
  }

  console.log("NotebookLM requires Google sign-in. Complete it in the opened browser window.");
  await page.bringToFront().catch(() => {});
  await waitForCondition(
    async () => {
      const url = page.url();
      const matches = await Promise.all(
        STRINGS.signIn.map((text) => pageContainsText(page, text).catch(() => false))
      );
      return !url.includes("accounts.google.com") && !matches.some(Boolean);
    },
    {
      timeoutMs: 600000,
      intervalMs: 1500,
      errorMessage: "Google / NotebookLM sign-in was not completed in time.",
    }
  );

  await page.goto("https://notebooklm.google.com/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
}

async function dismissYouTubePopups(page) {
  const buttons = [
    "Accept all",
    "I agree",
    "Got it",
    "Accept the use of cookies and other data for the purposes described",
    "\u5168\u90e8\u63a5\u53d7",
    "\u540c\u610f",
    "\u77e5\u9053\u4e86",
  ];

  for (const name of buttons) {
    const locator = page.getByRole("button", { name, exact: false });
    if ((await locator.count()) === 0) {
      continue;
    }
    await locator.first().click().catch(() => {});
    await page.waitForTimeout(500);
  }
}

async function prepareYouTubeFrame(page) {
  await page.waitForSelector("#movie_player", { timeout: 30000 });
  await page.waitForSelector("video", { timeout: 30000 });

  await dismissYouTubePopups(page);
  await page.locator("#movie_player").hover().catch(() => {});

  await page.evaluate(async (coverTimestampSeconds) => {
    const video = document.querySelector("video");
    if (!video) {
      return;
    }

    video.pause();
    if (Math.abs(video.currentTime - coverTimestampSeconds) > 0.1) {
      video.currentTime = coverTimestampSeconds;
      await new Promise((resolve) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          resolve();
        };
        video.addEventListener("seeked", onSeeked, { once: true });
        setTimeout(resolve, 1500);
      });
    }
    video.pause();
  }, COVER_TIMESTAMP_SECONDS);

  await page.waitForTimeout(1200);
  await page.locator("#movie_player").hover().catch(() => {});
  await page.waitForTimeout(700);

  // Keep the in-player title overlay while removing the bottom playback controls.
  await page.addStyleTag({
    content: `
      .ytp-chrome-bottom,
      .ytp-gradient-bottom,
      .ytp-progress-bar-container,
      .ytp-time-display,
      .ytp-chrome-controls,
      .ytp-cued-thumbnail-overlay-duration {
        display: none !important;
        opacity: 0 !important;
        visibility: hidden !important;
      }
    `,
  }).catch(() => {});
  await page.waitForTimeout(300);
}

async function createNotebook(page) {
  if (page.url().includes("/notebook/")) {
    return;
  }

  const clicked = await clickElementByHints(page, STRINGS.createNotebook, {
    selectors: ["body"],
  });

  if (!clicked) {
    throw new Error("Could not find the create notebook control.");
  }

  await waitForCondition(
    async () => page.url().includes("/notebook/"),
    {
      timeoutMs: 30000,
      errorMessage: "NotebookLM did not open a notebook workspace.",
    }
  );
}

async function addYouTubeSource(page, youtubeUrl) {
  await waitForCondition(
    async () => {
      const urlHasAddSource = page.url().includes("addSource=true");
      const bodyHasText = await page.evaluate((rawHints) => {
        const hints = rawHints.map((hint) => String(hint || "").toLowerCase());
        const text = (document.body?.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
        return hints.some((hint) => text.includes(hint));
      }, STRINGS.addSourceDialog).catch(() => false);
      const uploadButtonExists = await page.evaluate(() => {
        return Boolean(
          document.querySelector("button.upload-button, button[aria-label*='upload'], button[aria-label*='Upload'], button[aria-label*='\u4e0a\u4f20']")
        );
      }).catch(() => false);

      return urlHasAddSource || bodyHasText || uploadButtonExists;
    },
    {
      timeoutMs: 15000,
      intervalMs: 500,
      errorMessage: "NotebookLM add source entry point did not become available.",
    }
  );

  const dialogAlreadyOpen =
    page.url().includes("addSource=true") ||
    (await page.evaluate((rawHints) => {
      const hints = rawHints.map((hint) => String(hint || "").toLowerCase());
      const text = (document.body?.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
      return hints.some((hint) => text.includes(hint));
    }, STRINGS.addSourceDialog).catch(() => false));

  if (!dialogAlreadyOpen) {
    const opened = await page.evaluate(() => {
      const candidates = [
        "button.upload-button",
        "button[aria-label*='upload']",
        "button[aria-label*='Upload']",
        "button[aria-label*='\u4e0a\u4f20']",
      ];

      for (const selector of candidates) {
        const element = document.querySelector(selector);
        if (element) {
          element.click();
          return true;
        }
      }

      return false;
    });

    if (!opened) {
      throw new Error("Could not open the NotebookLM add source dialog.");
    }

    await waitForCondition(
      async () => {
        const text = await bodyText(page);
        const normalized = normalizeText(text);
        return STRINGS.addSourceDialog.some((hint) => normalized.includes(normalizeText(hint)));
      },
      {
        timeoutMs: 15000,
        errorMessage: "Add source dialog did not appear.",
      }
    );
  }

  await waitForCondition(
    async () =>
      page.evaluate((rawHints) => {
        const hints = rawHints.map((hint) => String(hint || "").toLowerCase());
        const buttons = Array.from(document.querySelectorAll(".cdk-overlay-pane button, add-sources-dialog button"));
        return buttons.some((button) => {
          const text = [
            button.innerText,
            button.textContent,
            button.getAttribute("aria-label"),
            button.getAttribute("title"),
          ]
            .filter(Boolean)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();

          return hints.some((hint) => text.includes(hint));
        });
      }, STRINGS.websiteSource),
    {
      timeoutMs: 15000,
      intervalMs: 500,
      errorMessage: "Website / YouTube source button did not appear.",
    }
  );

  const selectedWebsite = await page.evaluate((rawHints) => {
    const hints = rawHints.map((hint) => String(hint || "").toLowerCase());
    const buttons = Array.from(document.querySelectorAll(".cdk-overlay-pane button, add-sources-dialog button"));
    const match = buttons.find((button) => {
      const text = [
        button.innerText,
        button.textContent,
        button.getAttribute("aria-label"),
        button.getAttribute("title"),
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

      return hints.some((hint) => text.includes(hint));
    });

    if (!match) {
      return false;
    }

    match.scrollIntoView({ block: "center", inline: "center" });
    match.click();
    return true;
  }, STRINGS.websiteSource);

  if (!selectedWebsite) {
    throw new Error("Could not select the Website / YouTube source type.");
  }

  await waitForCondition(
    async () => (await countVisibleBySelector(page, "textarea[formcontrolname='urls']")) > 0,
    {
      timeoutMs: 15000,
      errorMessage: "Website / YouTube URL dialog did not appear.",
    }
  );

  const urlBox = page.locator("textarea[formcontrolname='urls']").first();
  await urlBox.click({ force: true });
  await urlBox.fill("");
  await urlBox.type(youtubeUrl, { delay: 15 });

  const confirmClicked =
    (await clickElementByHints(page, ["Insert", "Add", "Save", "\u63d2\u5165", "\u6dfb\u52a0"], {
      selectors: [".cdk-overlay-pane", "div.mat-mdc-dialog-actions", "[role='dialog']"],
      preferLast: true,
    })) ||
    (await page
      .locator("div.mat-mdc-dialog-actions button.mat-primary")
      .first()
      .click({ force: true })
      .then(() => true)
      .catch(() => false));

  if (!confirmClicked) {
    throw new Error("Could not confirm the YouTube source dialog.");
  }

  await waitForCondition(
    async () => {
      const text = normalizeText(await bodyText(page));
      if (STRINGS.sourceReady.some((hint) => text.includes(normalizeText(hint)))) {
        return true;
      }

      const urlDialogCount = await countVisibleBySelector(page, "textarea[formcontrolname='urls']");
      const sourceCards = await countVisibleBySelector(page, ".source-card, [data-testid='source-card']");
      return urlDialogCount === 0 && sourceCards > 0;
    },
    {
      timeoutMs: 120000,
      intervalMs: 1000,
      errorMessage: "NotebookLM did not finish importing the YouTube source.",
    }
  );
}

async function goToStudio(page) {
  const clicked = await clickElementByHints(page, STRINGS.studio, {
    selectors: ["div[role='tablist']", "body"],
  });

  if (!clicked) {
    throw new Error("Could not switch to the Studio tab.");
  }

  await waitForCondition(
    async () => (await countVisibleBySelector(page, ".create-artifact-button-container")) > 0,
    {
      timeoutMs: 15000,
      errorMessage: "Studio tab did not become available.",
    }
  );
}

async function countArtifactCards(page) {
  return countVisibleBySelector(page, "button.artifact-stretched-button");
}

async function listArtifactWrappers(page) {
  return page.evaluate(() => {
    return Array.from(document.querySelectorAll("button.artifact-stretched-button")).map((button, index) => {
      const wrapper = button.parentElement?.parentElement || button.parentElement || button;
      const text = (wrapper.innerText || wrapper.textContent || "").replace(/\s+/g, " ").trim();
      return {
        index,
        text,
        className: String(wrapper.className || ""),
      };
    });
  });
}

async function waitForArtifactReady(page, artifactIndex, label, timeoutMs = 600000) {
  await waitForCondition(
    async () => {
      const wrappers = await listArtifactWrappers(page);
      const target = wrappers[artifactIndex];
      if (!target) {
        return false;
      }

      const normalizedText = normalizeText(target.text);
      return !normalizedText.startsWith("sync ") && !target.className.includes("shimmer");
    },
    {
      timeoutMs,
      intervalMs: 2000,
      errorMessage: `Artifact did not finish generating: ${label}`,
    }
  );
}

async function expandMindMapNodes(page) {
  for (let pass = 0; pass < 10; pass += 1) {
    const clickedCount = await page.evaluate(() => {
      let clicked = 0;

      const treeItems = Array.from(document.querySelectorAll("g[role='treeitem']"));
      for (const item of treeItems) {
        const label = item.getAttribute("aria-label") || "";
        const text = (item.textContent || "").replace(/\s+/g, " ").trim();
        const rect = item.getBoundingClientRect();

        if (!label.includes("\u5b50\u9879") && !label.toLowerCase().includes("child")) {
          continue;
        }

        if (!text.includes(">")) {
          continue;
        }

        if (rect.width === 0 || rect.height === 0) {
          continue;
        }

        item.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, view: window }));
        item.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
        item.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
        item.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
        clicked += 1;
      }

      return clicked;
    });

    if (!clickedCount) {
      break;
    }

    await page.waitForTimeout(1200);
  }
}

async function captureMindMapContent(page, outputFile) {
  const svg = page.locator(".mindmap svg[role='tree'], .mindmap-container svg[role='tree']").first();
  if ((await svg.count()) === 0) {
    return null;
  }

  await page.evaluate(() => {
    const shouldHide = (element) => {
      const text = [
        element.innerText,
        element.textContent,
        element.getAttribute?.("aria-label"),
        element.getAttribute?.("title"),
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

      return [
        "download",
        "thumb",
        "collapse_content",
        "expand_all",
        "arrow_back",
        "close",
      ].some((token) => text.includes(token));
    };

    for (const element of document.querySelectorAll("button, [role='button']")) {
      if (shouldHide(element)) {
        element.style.visibility = "hidden";
      }
    }

    document.querySelectorAll(".annotation-controls, .zoom-buttons, .panel-header, .studio-panel-header")
      .forEach((element) => {
        element.style.visibility = "hidden";
      });
  }).catch(() => {});

  await page.waitForTimeout(300);
  await svg.screenshot({ path: outputFile });
  return { path: outputFile, mode: "mindmap-screenshot" };
}

async function clickArtifactCreateCard(page, labels) {
  const clicked = await page.evaluate((rawLabels) => {
    const labels = rawLabels.map((label) => String(label || "").toLowerCase());
    const cards = Array.from(document.querySelectorAll(".create-artifact-button-container"));

    const match = cards.find((card) => {
      const text = [
        card.innerText,
        card.textContent,
        card.getAttribute("aria-label"),
        card.getAttribute("title"),
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

      return labels.some((label) => text.includes(label.toLowerCase()));
    });

    if (!match) {
      return false;
    }

    match.scrollIntoView({ block: "center", inline: "center" });
    match.click();
    return true;
  }, labels);

  if (!clicked) {
    throw new Error(`Could not find Studio artifact card: ${labels.join(", ")}`);
  }
}

async function openArtifactByIndex(page, artifactIndex) {
  const cards = page.locator("button.artifact-stretched-button");
  const count = await cards.count();
  if (count === 0 || artifactIndex >= count) {
    throw new Error("The requested artifact card is not available yet.");
  }

  await cards.nth(artifactIndex).scrollIntoViewIfNeeded().catch(() => {});
  await cards.nth(artifactIndex).click({ force: true });
  await page.waitForTimeout(1200);
}

async function waitForDownload(page, clicker) {
  const downloadPromise = page.waitForEvent("download", { timeout: 15000 }).catch(() => null);
  const popupPromise = page.context().waitForEvent("page", { timeout: 15000 }).catch(() => null);

  const clicked = await clicker();
  if (!clicked) {
    return null;
  }

  const [download, popup] = await Promise.all([downloadPromise, popupPromise]);
  if (download) {
    return { kind: "download", value: download };
  }

  if (popup) {
    await popup.waitForLoadState("domcontentloaded").catch(() => {});
    return { kind: "popup", value: popup };
  }

  return null;
}

async function clickDownloadAction(page, selectors) {
  return clickElementByHints(page, STRINGS.download, {
    selectors,
    preferLast: true,
  });
}

async function clickMoreAction(page, selectors) {
  return clickElementByHints(page, STRINGS.more, {
    selectors,
    preferLast: true,
  });
}

async function trySavePopupContent(popup, outputFile) {
  const image = popup.locator("img").first();
  if ((await image.count()) > 0) {
    await image.screenshot({ path: outputFile }).catch(() => null);
    await popup.close().catch(() => {});
    return true;
  }

  await popup.screenshot({ path: outputFile, fullPage: true }).catch(() => null);
  await popup.close().catch(() => {});
  return true;
}

async function tryDownloadArtifact(page, outputFile, artifactIndex) {
  await openArtifactByIndex(page, artifactIndex);

  const body = normalizeText(await bodyText(page));
  const isMindMap = body.includes("mind") || body.includes("\u601d\u7ef4");
  if (isMindMap) {
    await expandMindMapNodes(page);
    const capturedMindMap = await captureMindMapContent(page, outputFile).catch(() => null);
    if (capturedMindMap) {
      return capturedMindMap;
    }
  }

  const directDownload = await waitForDownload(page, async () =>
    clickDownloadAction(page, [".cdk-overlay-pane", "[role='dialog']", "body"])
  );
  if (directDownload?.kind === "download") {
    await directDownload.value.saveAs(outputFile);
    return { path: outputFile, mode: "download" };
  }
  if (directDownload?.kind === "popup") {
    await trySavePopupContent(directDownload.value, outputFile);
    return { path: outputFile, mode: "popup-capture" };
  }

  const moreOpened = await clickMoreAction(page, [".cdk-overlay-pane", "[role='dialog']", "body"]);
  if (moreOpened) {
    await page.waitForTimeout(600);
    const menuDownload = await waitForDownload(page, async () =>
      clickDownloadAction(page, [".cdk-overlay-pane", "[role='menu']", "body"])
    );
    if (menuDownload?.kind === "download") {
      await menuDownload.value.saveAs(outputFile);
      return { path: outputFile, mode: "download" };
    }
    if (menuDownload?.kind === "popup") {
      await trySavePopupContent(menuDownload.value, outputFile);
      return { path: outputFile, mode: "popup-capture" };
    }
  }

  return null;
}

async function captureArtifactFallback(page, outputFile) {
  const image = page.locator(".cdk-overlay-pane img, .cdk-overlay-pane canvas").last();
  if ((await image.count()) > 0) {
    await image.screenshot({ path: outputFile }).catch(() => null);
    return { path: outputFile, mode: "screenshot" };
  }

  const dialogs = page.locator(".cdk-overlay-pane");
  const dialogCount = await dialogs.count();
  if (dialogCount > 0) {
    await dialogs.nth(dialogCount - 1).screenshot({ path: outputFile }).catch(async () => {
      await page.screenshot({ path: outputFile, fullPage: true });
    });
    return { path: outputFile, mode: "screenshot" };
  }

  await page.screenshot({ path: outputFile, fullPage: true });
  return { path: outputFile, mode: "screenshot" };
}

async function generateArtifact(page, { labels, outputFile }) {
  await goToStudio(page);
  const beforeCount = await countArtifactCards(page);

  await clickArtifactCreateCard(page, labels);

  await waitForCondition(
    async () => (await countArtifactCards(page)) > beforeCount,
    {
      timeoutMs: 180000,
      intervalMs: 1500,
      errorMessage: `Artifact generation timed out: ${labels.join(", ")}`,
    }
  );

  const artifactIndex = beforeCount;
  await waitForArtifactReady(page, artifactIndex, labels[0]);

  const downloaded = await tryDownloadArtifact(page, outputFile, artifactIndex);
  if (downloaded) {
    return downloaded;
  }

  return captureArtifactFallback(page, outputFile);
}

async function closeOverlayContainers(page) {
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    document.querySelectorAll(".cdk-overlay-backdrop").forEach((element) => element.click());
  });
  await page.waitForTimeout(300);
}

async function openFreshReportDialog(page) {
  await closeOverlayContainers(page);
  await goToStudio(page);
  await clickArtifactCreateCard(page, STRINGS.report);

  await waitForCondition(
    async () => {
      const text = normalizeText(await bodyText(page));
      return STRINGS.createReport.some((hint) => text.includes(normalizeText(hint)));
    },
    {
      timeoutMs: 15000,
      errorMessage: "Report dialog did not appear.",
    }
  );
}

async function selectBlogSubtype(page) {
  const selected = await page.evaluate((rawHints) => {
    const hints = rawHints.map((hint) => String(hint || "").toLowerCase());
    const scopes = Array.from(document.querySelectorAll(".cdk-overlay-pane.customization-dialog-panel, .cdk-overlay-pane"));
    const scope = scopes.at(-1) || document;

    const buttons = Array.from(scope.querySelectorAll("button.primary-action-button, button, [role='button']"));
    const match = buttons.find((button) => {
      const text = [
        button.innerText,
        button.textContent,
        button.getAttribute("aria-label"),
        button.getAttribute("title"),
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

      return hints.some((hint) => text.includes(hint));
    });

    if (!match) {
      return false;
    }

    match.scrollIntoView({ block: "center", inline: "center" });
    match.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    match.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    match.click();
    return true;
  }, STRINGS.blog);

  return selected;
}

async function clickGenerateReport(page) {
  const success = await waitForCondition(
    async () => {
      const button = page.locator("button.generate-button").first();
      return (await button.count()) > 0 && !(await button.isDisabled());
    },
    {
      timeoutMs: 15000,
      intervalMs: 500,
      errorMessage: "Report generate button never became enabled.",
    }
  );

  if (!success) {
    throw new Error("Report generate button did not become ready.");
  }

  const clicked =
    (await page
      .locator("button.generate-button")
      .first()
      .click({ force: true })
      .then(() => true)
      .catch(() => false)) ||
    (await clickElementByHints(page, STRINGS.generate, {
      selectors: [".cdk-overlay-pane.customization-dialog-panel", ".cdk-overlay-pane", "[role='dialog']"],
      preferLast: true,
    }));

  if (!clicked) {
    throw new Error("Could not click the report generate button.");
  }
}

async function extractLatestReply(page) {
  const replies = await page.evaluate(() => {
    return Array.from(document.querySelectorAll(".to-user-container .message-text-content"))
      .map((element) => (element.textContent || "").trim())
      .filter((text) => text.length > 0);
  });

  return replies.at(-1) || "";
}

async function extractLongestVisibleText(page) {
  return page.evaluate(() => {
    const selectors = [
      ".to-user-container .message-text-content",
      "article",
      "main",
      ".report-content",
      ".artifact-content",
      ".artifact-viewer",
      ".markdown-preview-view",
      ".ProseMirror",
    ];

    const candidates = [];
    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        const text = (element.textContent || "").replace(/\s+/g, " ").trim();
        if (text.length > 200) {
          candidates.push(text);
        }
      }
    }

    const bodyText = (document.body?.innerText || "").replace(/\s+/g, " ").trim();
    if (bodyText.length > 200) {
      candidates.push(bodyText);
    }

    return candidates.sort((left, right) => right.length - left.length)[0] || "";
  });
}

async function generateBlogReport(page) {
  await goToStudio(page);
  const beforeCount = await countArtifactCards(page);
  await openFreshReportDialog(page);

  const subtypeSelected = await selectBlogSubtype(page);
  if (!subtypeSelected) {
    throw new Error("Could not select the NotebookLM report subtype for blog posts.");
  }

  const previousReply = await extractLatestReply(page);
  const previousReplyCount = await countVisibleBySelector(page, ".to-user-container .message-text-content");

  await clickGenerateReport(page);
  await closeOverlayContainers(page);

  const replyResult = await waitForCondition(
    async () => {
      const latestReply = await extractLatestReply(page);
      const replyCount = await countVisibleBySelector(page, ".to-user-container .message-text-content");
      return latestReply.length > 500 && (replyCount > previousReplyCount || latestReply !== previousReply);
    },
    {
      timeoutMs: 180000,
      intervalMs: 1500,
    }
  ).catch(() => false);

  if (replyResult) {
    return extractLatestReply(page);
  }

  await waitForCondition(
    async () => (await countArtifactCards(page)) > beforeCount,
    {
      timeoutMs: 180000,
      intervalMs: 1500,
      errorMessage: "NotebookLM did not start producing the report artifact.",
    }
  );

  const artifactIndex = beforeCount;
  await waitForArtifactReady(page, artifactIndex, STRINGS.report[0]);
  await openArtifactByIndex(page, artifactIndex);
  await page.waitForTimeout(1500);

  const text = await extractLongestVisibleText(page);
  if (!text || text.length < 500) {
    throw new Error("Could not extract enough text from the generated report artifact.");
  }

  return text;
}

export async function captureYouTubeCover({
  youtubeUrl,
  outputFile,
  executablePath,
}) {
  const browser = await chromium.launch({
    headless: false,
    executablePath,
    channel: executablePath ? undefined : "chrome",
  });
  const context = await browser.newContext({
    viewport: COVER_VIEWPORT,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  try {
    await page.goto(youtubeUrl, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const title = (await page.title()).replace(/\s*-\s*YouTube\s*$/i, "").trim();
    await prepareYouTubeFrame(page);

    const player = page.locator("#movie_player");
    if ((await player.count()) > 0) {
      await player.first().screenshot({ path: outputFile });
    } else {
      await page.screenshot({ path: outputFile, fullPage: true });
    }

    return { title };
  } finally {
    await context.close();
    await browser.close();
  }
}

export async function collectNotebookLmArtifacts({
  youtubeUrl,
  outputDir,
  userDataDir,
  executablePath,
  profileDirectory,
  sourceUserDataDir,
}) {
  const context = await launchPersistentBrowser({
    userDataDir,
    headless: false,
    executablePath,
    profileDirectory,
    sourceUserDataDir,
  });
  const page = await getNotebookPage(context);
  await page.bringToFront().catch(() => {});
  const result = {
    blogEnglish: "",
    notes: [],
    artifacts: {
      mindMap: null,
      infographic: null,
    },
  };

  try {
    await ensureAuthenticated(page);
    await createNotebook(page);
    await addYouTubeSource(page, youtubeUrl);

    const mindMapFile = path.join(outputDir, "mind-map.png");
    result.artifacts.mindMap = await generateArtifact(page, {
      labels: STRINGS.mindMap,
      outputFile: mindMapFile,
    }).catch((error) => {
      result.notes.push(`Mind map generation failed: ${error.message}`);
      return null;
    });

    const infographicFile = path.join(outputDir, "infographic.png");
    result.artifacts.infographic = await generateArtifact(page, {
      labels: STRINGS.infographic,
      outputFile: infographicFile,
    }).catch((error) => {
      result.notes.push(`Infographic generation failed: ${error.message}`);
      return null;
    });

    result.blogEnglish = await generateBlogReport(page).catch((error) => {
      result.notes.push(`Blog report generation failed: ${error.message}`);
      return "";
    });

    if (!result.blogEnglish) {
      result.notes.push("Blog extraction failed. Fill blog-en.md manually if needed.");
    }

    return result;
  } finally {
    await context.close();
  }
}

export async function writeBlogEnglish(filePath, text) {
  const value = unique([text]).join("\n\n").trim();
  await fs.writeFile(filePath, `${value}\n`, "utf8");
}
