import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import { chromium } from "playwright";

const DEFAULT_VIEWPORT = { width: 1440, height: 1100 };
const DEFAULT_CDP_PORT = 9222;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function endpointAvailable(endpoint) {
  try {
    const response = await fetch(`${endpoint}/json/version`);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForEndpoint(endpoint, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await endpointAvailable(endpoint)) {
      return;
    }
    await sleep(500);
  }

  throw new Error(`Chrome remote debugging endpoint did not start: ${endpoint}`);
}

async function launchChromeOverCdp({ executablePath, profileDirectory, userDataDir }) {
  const endpoint = `http://127.0.0.1:${DEFAULT_CDP_PORT}`;

  if (!(await endpointAvailable(endpoint))) {
    if (!executablePath || !userDataDir) {
      throw new Error("Chrome executable path and local user data dir are required for CDP mode.");
    }

    await fs.mkdir(userDataDir, { recursive: true });

    const args = [
      `--remote-debugging-port=${DEFAULT_CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "https://notebooklm.google.com/",
    ];

    if (profileDirectory) {
      args.push(`--profile-directory=${profileDirectory}`);
    }

    spawn(executablePath, args, {
      stdio: "ignore",
      windowsHide: false,
    });
    await waitForEndpoint(endpoint, 30000);
  }

  const browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  if (!context) {
    await browser.close().catch(() => {});
    throw new Error("Could not access the default Chrome context over CDP.");
  }

  return {
    pages() {
      return context.pages();
    },
    async newPage() {
      return context.newPage();
    },
    async close() {
      await browser.close().catch(() => {});
    },
  };
}

export async function promptLine(prompt) {
  const rl = readline.createInterface({ input, output });
  try {
    return (await rl.question(prompt)).trim();
  } finally {
    rl.close();
  }
}

export async function waitForEnter(prompt) {
  await promptLine(`${prompt}\nPress Enter to continue... `);
}

export async function launchPersistentBrowser({
  userDataDir,
  headless = false,
  executablePath,
  profileDirectory,
  sourceUserDataDir,
}) {
  if (!headless && executablePath) {
    return launchChromeOverCdp({
      executablePath,
      profileDirectory,
      userDataDir,
    });
  }

  try {
    return await chromium.launchPersistentContext(userDataDir, {
      headless,
      executablePath,
      channel: executablePath ? undefined : "chrome",
      viewport: DEFAULT_VIEWPORT,
      args: profileDirectory ? [`--profile-directory=${profileDirectory}`] : [],
    });
  } catch (error) {
    if (String(error.message).includes("Executable doesn't exist")) {
      throw new Error(
        "Playwright Chromium is not installed. Run `npx playwright install chromium` from the skill folder."
      );
    }
    throw error;
  }
}

export async function clickFirst(page, candidates, options = {}) {
  for (const candidate of candidates) {
    const locator = page.getByRole(candidate.role ?? "button", {
      name: candidate.name,
      exact: candidate.exact ?? false,
    });
    if ((await locator.count()) > 0) {
      await locator.first().click(options);
      return candidate.name;
    }
  }

  throw new Error(`Could not find any candidate elements: ${candidates.map((c) => c.name).join(", ")}`);
}

export async function clickIfPresent(page, candidates, options = {}) {
  for (const candidate of candidates) {
    const locator = page.getByRole(candidate.role ?? "button", {
      name: candidate.name,
      exact: candidate.exact ?? false,
    });
    if ((await locator.count()) > 0) {
      await locator.first().click(options);
      return true;
    }
  }

  return false;
}

export async function fillFirstTextbox(page, value) {
  const textboxes = [
    page.getByRole("textbox"),
    page.locator("textarea"),
    page.locator("input[type='text']"),
    page.locator("input[type='url']"),
  ];

  for (const locator of textboxes) {
    if ((await locator.count()) > 0) {
      await locator.first().fill(value);
      return true;
    }
  }

  return false;
}

export async function pageContainsText(page, text) {
  return (await page.getByText(text, { exact: false }).count()) > 0;
}
