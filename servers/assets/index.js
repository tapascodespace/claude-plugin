#!/usr/bin/env node
// Lumina asset-generation MCP server.
// Exposes text->3D, text->SFX, and cache tools over stdio. Binaries land directly in the
// engine's asset folder (out_dir) so the engine MCP can import them immediately.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import path from "node:path";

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

function pick3DProvider(requested) {
  const want = requested || env.ASSET_PROVIDER || "meshy";
  if (want === "tripo" && env.TRIPO_API_KEY) return "tripo";
  if (want === "meshy" && env.MESHY_API_KEY) return "meshy";
  // Fall back to whichever key exists.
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
      "for the engine MCP to import. Note: generation is async and can take 30s-several minutes.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "What to model, e.g. 'a low-poly golden coin with a star emblem'." },
        out_dir: {
          type: "string",
          description: "Absolute path to write the .glb into (e.g. the Unity project's Assets/Models folder).",
        },
        file_name: { type: "string", description: "Optional file name (without extension)." },
        art_style: {
          type: "string",
          enum: ["realistic", "sculpture"],
          description: "Meshy art style. Default 'realistic'.",
        },
        refine: {
          type: "boolean",
          description: "Meshy only: run the refine stage for higher quality (slower). Default false for loop speed.",
        },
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
    description:
      "Report which generation providers are configured (which API keys are present). Never returns the key values.",
    inputSchema: { type: "object", properties: {} },
  },
];

function ok(text) {
  return { content: [{ type: "text", text }] };
}
function fail(text) {
  return { content: [{ type: "text", text }], isError: true };
}

async function handleGenerate3D(args) {
  const provider = pick3DProvider(args.provider);
  if (!provider) {
    return fail("No 3D provider configured. Set MESHY_API_KEY or TRIPO_API_KEY in the plugin config.");
  }
  const key = cacheKey(["3d", provider, args.prompt, args.art_style, !!args.refine]);
  const fileName = `${slug(args.file_name || args.prompt)}-${key}.glb`;
  const outPath = await resolveOutPath(args.out_dir, fileName);

  if (await fileExists(outPath)) {
    return ok(`Cache hit — reused existing model at:\n${outPath}`);
  }

  let result;
  if (provider === "tripo") {
    result = await tripoTextTo3D({ key: env.TRIPO_API_KEY, prompt: args.prompt, outPath });
  } else {
    result = await meshyTextTo3D({
      key: env.MESHY_API_KEY,
      prompt: args.prompt,
      outPath,
      artStyle: args.art_style,
      refine: !!args.refine,
    });
  }
  await recordAsset({ key, kind: "3d", provider, prompt: args.prompt, path: result.localPath });
  return ok(
    `Generated 3D model with ${provider}.\nLocal path: ${result.localPath}\nTask: ${result.taskId}\n` +
      `Import this into the engine via the engine MCP (e.g. Unity AssetDatabase import).`
  );
}

async function handleGenerateSfx(args) {
  if (!env.ELEVENLABS_API_KEY) {
    return fail("No audio provider configured. Set ELEVENLABS_API_KEY in the plugin config.");
  }
  const key = cacheKey(["sfx", args.prompt, args.duration_seconds]);
  const fileName = `${slug(args.file_name || args.prompt)}-${key}.mp3`;
  const outPath = await resolveOutPath(args.out_dir, fileName);
  if (await fileExists(outPath)) {
    return ok(`Cache hit — reused existing sfx at:\n${outPath}`);
  }
  const result = await elevenLabsSfx({
    key: env.ELEVENLABS_API_KEY,
    prompt: args.prompt,
    outPath,
    durationSeconds: args.duration_seconds,
  });
  await recordAsset({ key, kind: "sfx", provider: "elevenlabs", prompt: args.prompt, path: result.localPath });
  return ok(`Generated sound effect.\nLocal path: ${result.localPath}`);
}

async function handleList() {
  const manifest = await readCacheManifest();
  const entries = Object.values(manifest);
  if (!entries.length) return ok("No assets generated yet.");
  const lines = entries.map((e) => `- [${e.kind}] "${e.prompt}" -> ${e.path}`);
  return ok(`Generated assets (cache: ${CACHE_DIR}):\n${lines.join("\n")}`);
}

function handleStatus() {
  const status = {
    meshy: !!env.MESHY_API_KEY,
    tripo: !!env.TRIPO_API_KEY,
    elevenlabs: !!env.ELEVENLABS_API_KEY,
    preferred_3d_provider: pick3DProvider() || "none",
    cache_dir: CACHE_DIR,
  };
  return ok(JSON.stringify(status, null, 2));
}

const server = new Server({ name: "lumina-assets", version: "0.1.0" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;
  try {
    switch (name) {
      case "generate_3d_model":
        return await handleGenerate3D(args);
      case "generate_audio_sfx":
        return await handleGenerateSfx(args);
      case "list_generated_assets":
        return await handleList();
      case "providers_status":
        return handleStatus();
      default:
        return fail(`Unknown tool: ${name}`);
    }
  } catch (err) {
    return fail(`${name} failed: ${err?.message || String(err)}`);
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Logs go to stderr so they don't corrupt the stdio JSON-RPC stream.
  console.error(`[lumina-assets] MCP server ready. Cache: ${path.resolve(CACHE_DIR)}`);
}

main().catch((err) => {
  console.error("[lumina-assets] fatal:", err);
  process.exit(1);
});
