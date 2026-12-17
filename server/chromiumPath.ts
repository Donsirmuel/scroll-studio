import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

let cachedExecutablePath: string | null = null;

function findBinaryRecursive(dir: string, targetNames: string[], maxDepth = 4): string | null {
  if (maxDepth < 0 || !fs.existsSync(dir)) return null;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile() && targetNames.includes(entry.name)) {
      return fullPath;
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      const found = findBinaryRecursive(path.join(dir, entry.name), targetNames, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

export function resolveChromiumExecutablePath(): string | undefined {
  if (cachedExecutablePath && fs.existsSync(cachedExecutablePath)) {
    return cachedExecutablePath;
  }

  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH;
  if (envPath && fs.existsSync(envPath)) {
    cachedExecutablePath = envPath;
    return envPath;
  }

  const msPlaywrightDir = process.env.PLAYWRIGHT_BROWSERS_PATH || '/ms-playwright';
  if (fs.existsSync(msPlaywrightDir)) {
    const found = findBinaryRecursive(msPlaywrightDir, [
      'chrome-headless-shell',
      'chrome',
      'chromium',
    ]);
    if (found) {
      cachedExecutablePath = found;
      return found;
    }
  }

  const systemCandidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) {
      cachedExecutablePath = candidate;
      return candidate;
    }
  }

  try {
    const pwDefault = chromium.executablePath();
    if (pwDefault && fs.existsSync(pwDefault)) {
      cachedExecutablePath = pwDefault;
      return pwDefault;
    }
  } catch {
    // ignore
  }

  return undefined;
}

export async function launchStudioBrowser() {
  const executablePath = resolveChromiumExecutablePath();
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-ipc-flooding-protection',
      '--font-render-hinting=none',
    ],
  });
}
