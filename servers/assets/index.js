#!/usr/bin/env node
// Lumina asset-generation MCP server — ZERO external dependencies.
// Speaks the MCP stdio transport (newline-delimited JSON-RPC 2.0) directly, so the plugin works
// the instant it is installed from the marketplace — no `npm install`, no terminal. Requires only
// Node.js 18+ (for global fetch).
//
// Tools: generate_3d_model (Meshy/Tripo), generate_audio_sfx (ElevenLabs), list_generated_assets,
// providers_status. Binaries land in the engine's asset folder so the engine MCP can import them.
import { meshyTextTo3D } from "./lib/meshy.js";
import { tripoTextTo3D } from "./lib/tripo.js";
import { elevenLabsSfx } from "./lib/elevenlabs.js";
import {
  cacheKey,
  resolveOutPath,
  fileExists,
  readCacheManifest,
  writeCacheManifest,
  CACHE_DIR,
} from "./lib/util.js";

const env = process.env;
const SERVER_INFO = { name: "lumina-assets", version: "0.1.0" };
const DEFAULT_PROTOCOL = "2025-06-18";

/* ----------------------------- tool definitions ----------------------------- */

function pick3DProvider(requested) {
  const want = requested || env.ASSET_PROVIDER || "meshy";
  if (want === "tripo" && env.TRIPO_API_KEY) return "tripo";
  if (want === "meshy" && env.MESHY_API_KEY) return "meshy";
  if (env.MESHY_API_KEY) return "meshy";
  if (env.TRIPO_API_KEY) return "tripo";
  return null;
}

function slug(s) {
  return (s || "asset").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "asset";
}

async function recordAsset(entry) {
  const manifest = await readCacheManifest();
  manifest[entry.key] = { ...entry, createdAt: new Date().toISOString() };
  await writeCacheManifest(manifest);
}

const TOOLS = [
  {
    name: "generate_3d_model",
    description:
      "Generate a game-ready 3D model (GLB with PBR textures) from a text prompt via Meshy or Tripo, " +
      "and download it into out_dir. Identical prompts reuse a cached file. Returns the local file path " +
      "for the engine MCP to import. Generation is async and can take 30s-several minutes.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "What to model, e.g. 'a low-poly golden coin with a star emblem'." },
        out_dir: { type: "string", description: "Absolute path to write the .glb into (e.g. the Unity project's Assets/Models folder)." },
        file_name: { type: "string", description: "Optional file name (without extension)." },
        art_style: { type: "string", enum: ["realistic", "sculpture"], description: "Meshy art style. Default 'realistic'." },
        refine: { type: "boolean", description: "Meshy only: run the refine stage for higher quality (slower). Default false." },
        provider: { type: "string", enum: ["meshy", "tripo"], description: "Override the 3D provider." },
      },
      required: ["prompt", "out_dir"],
    },
  },
  {
    name: "generate_audio_sfx",
    description: "Generate a sound effect (mp3) from a text prompt via ElevenLabs and save it into out_dir.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "The sound to create, e.g. 'short bright coin pickup chime'." },
        out_dir: { type: "string", description: "Absolute path to write the .mp3 into (e.g. Assets/Audio)." },
        file_name: { type: "string", description: "Optional file name (without extension)." },
        duration_seconds: { type: "number", description: "Optional target duration (0.5-22)." },
      },
      required: ["prompt", "out_dir"],
    },
  },
  {
    name: "list_generated_assets",
    description: "List assets Lumina has generated this project (from the cache manifest), with prompts and paths.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "providers_status",
    description: "Report which generation providers are configured (which API keys are present). Never returns the key values.",
    inputSchema: { type: "object", properties: {} },
  },
];

/* ------------------------------- tool handlers ------------------------------ */

function ok(text) {
  return { content: [{ type: "text", text }] };
}
function fail(text) {
  return { content: [{ type: "text", text }], isError: true };
}

async function handleGenerate3D(args) {
  const provider = pick3DProvider(args.provider);
  if (!provider) return fail("No 3D provider configured. Set MESHY_API_KEY or TRIPO_API_KEY in the plugin config.");

  const key = cacheKey(["3d", provider, args.prompt, args.art_style, !!args.refine]);
  const fileName = `${slug(args.file_name || args.prompt)}-${key}.glb`;
  const outPath = await resolveOutPath(args.out_dir, fileName);
  if (await fileExists(outPath)) return ok(`Cache hit — reused existing model at:\n${outPath}`);

  let result;
  if (provider === "tripo") {
    result = await tripoTextTo3D({ key: env.TRIPO_API_KEY, prompt: args.prompt, outPath });
  } else {
    result = await meshyTextTo3D({ key: env.MESHY_API_KEY, prompt: args.prompt, outPath, artStyle: args.art_style, refine: !!args.refine });
  }
  await recordAsset({ key, kind: "3d", provider, prompt: args.prompt, path: result.localPath });
  return ok(`Generated 3D model with ${provider}.\nLocal path: ${result.localPath}\nTask: ${result.taskId}\nImport this via the engine MCP (e.g. Unity AssetDatabase import).`);
}

async function handleGenerateSfx(args) {
  if (!env.ELEVENLABS_API_KEY) return fail("No audio provider configured. Set ELEVENLABS_API_KEY in the plugin config.");
  const key = cacheKey(["sfx", args.prompt, args.duration_seconds]);
  const fileName = `${slug(args.file_name || args.prompt)}-${key}.mp3`;
  const outPath = await resolveOutPath(args.out_dir, fileName);
  if (await fileExists(outPath)) return ok(`Cache hit — reused existing sfx at:\n${outPath}`);
  const result = await elevenLabsSfx({ key: env.ELEVENLABS_API_KEY, prompt: args.prompt, outPath, durationSeconds: args.duration_seconds });
  await recordAsset({ key, kind: "sfx", provider: "elevenlabs", prompt: args.prompt, path: result.localPath });
  return ok(`Generated sound effect.\nLocal path: ${result.localPath}`);
}

async function handleList() {
  const manifest = await readCacheManifest();
  const entries = Object.values(manifest);
  if (!entries.length) return ok("No assets generated yet.");
  return ok(`Generated assets (cache: ${CACHE_DIR}):\n${entries.map((e) => `- [${e.kind}] "${e.prompt}" -> ${e.path}`).join("\n")}`);
}

function handleStatus() {
  return ok(
    JSON.stringify(
      {
        meshy: !!env.MESHY_API_KEY,
        tripo: !!env.TRIPO_API_KEY,
        elevenlabs: !!env.ELEVENLABS_API_KEY,
        preferred_3d_provider: pick3DProvider() || "none",
        cache_dir: CACHE_DIR,
      },
      null,
      2
    )
  );
}

async function dispatchTool(name, args = {}) {
  switch (name) {
    case "generate_3d_model": return handleGenerate3D(args);
    case "generate_audio_sfx": return handleGenerateSfx(args);
    case "list_generated_assets": return handleList();
    case "providers_status": return handleStatus();
    default: return fail(`Unknown tool: ${name}`);
  }
}

/* --------------------------- minimal MCP transport -------------------------- */
// MCP stdio: newline-delimited JSON-RPC 2.0. Requests have an id and need a response;
// notifications have no id and get none. Logs go to stderr to keep stdout clean.

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}
function reply(id, result) {
  send({ jsonrpc: "2.0", id, result });
}
function replyError(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

async function handleMessage(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;

  try {
    switch (method) {
      case "initialize": {
        const protocolVersion = params?.protocolVersion || DEFAULT_PROTOCOL;
        return reply(id, { protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO });
      }
      case "notifications/initialized":
      case "initialized":
        return; // notification, no reply
      case "ping":
        return reply(id, {});
      case "tools/list":
        return reply(id, { tools: TOOLS });
      case "tools/call": {
        const result = await dispatchTool(params?.name, params?.arguments || {});
        return reply(id, result);
      }
      default:
        if (isRequest) replyError(id, -32601, `Method not found: ${method}`);
        return;
    }
  } catch (err) {
    if (isRequest) replyError(id, -32603, `Internal error: ${err?.message || String(err)}`);
    else console.error("[lumina-assets] error handling notification:", err);
  }
}

function main() {
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        console.error("[lumina-assets] skipping non-JSON line:", line.slice(0, 120));
        continue;
      }
      handleMessage(msg);
    }
  });
  process.stdin.on("end", () => process.exit(0));
  console.error(`[lumina-assets] MCP server ready (zero-dep). Cache: ${CACHE_DIR}`);
}

main();
