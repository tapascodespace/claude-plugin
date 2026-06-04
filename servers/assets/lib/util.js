// Shared helpers for the Lumina asset MCP server: HTTP, polling, download, cache.
import { createHash } from "node:crypto";
import { mkdir, writeFile, readFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";

export const CACHE_DIR =
  process.env.LUMINA_CACHE_DIR || path.join(process.cwd(), ".lumina-cache");

/** Stable content-addressed key for a generation request, so identical prompts reuse cached binaries. */
export function cacheKey(parts) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

export async function fileExists(p) {
  try {
    await access(p, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/** fetch + JSON with a clear error surface (status + body excerpt) for the agent to read. */
export async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}: ${text.slice(0, 500)}`);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return text;
  }
}

/** Poll an async generation job until it reaches a terminal state or times out. */
export async function pollUntil(fn, { intervalMs = 4000, timeoutMs = 300000 } = {}) {
  const start = Date.now();
  // Date.now() is fine here — this runs in a separate Node process, not the workflow runtime.
  for (;;) {
    const { done, value } = await fn();
    if (done) return value;
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s waiting for the generation job.`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

/** Download a remote binary to disk, returning the absolute path written. */
export async function downloadTo(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(destPath), { recursive: true });
  await writeFile(destPath, buf);
  return destPath;
}

/** Resolve where an asset should land: an explicit outDir, else the cache. Ensures the dir exists. */
export async function resolveOutPath(outDir, fileName) {
  const dir = outDir || CACHE_DIR;
  await mkdir(dir, { recursive: true });
  return path.join(dir, fileName);
}

export async function readCacheManifest() {
  const p = path.join(CACHE_DIR, "manifest.json");
  if (!(await fileExists(p))) return {};
  try {
    return JSON.parse(await readFile(p, "utf8"));
  } catch {
    return {};
  }
}

export async function writeCacheManifest(manifest) {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(path.join(CACHE_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
}
