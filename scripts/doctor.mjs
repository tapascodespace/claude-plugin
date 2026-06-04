#!/usr/bin/env node
// Lumina doctor: runs at SessionStart. Checks prerequisites and tells the user/agent what's
// missing, so the build loop fails early with a clear message instead of deep in a tool call.
// Output goes to stdout and is surfaced to the session as context.
import { execSync } from "node:child_process";
import process from "node:process";

function has(cmd) {
  try {
    const probe = process.platform === "win32" ? `where ${cmd}` : `command -v ${cmd}`;
    execSync(probe, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function nodeMajor() {
  return parseInt(process.versions.node.split(".")[0], 10);
}

const checks = [];

// Node 18+ (required by the lumina-assets MCP server for global fetch).
checks.push({
  name: "Node.js >= 18",
  ok: nodeMajor() >= 18,
  hint: `Found Node ${process.versions.node}. The asset server needs Node 18+ (global fetch).`,
});

// Unity CLI (optional but enables the headless build/test fallback).
const unityCli = has("Unity") || has("unity") || has("Unity.exe");
checks.push({
  name: "Unity CLI on PATH",
  ok: unityCli,
  optional: true,
  hint: "Not found. Editor-connected builds still work; headless build-verify fallback won't. Add the Unity Editor to PATH to enable it.",
});

// git + git-lfs (for binary asset versioning).
checks.push({ name: "git", ok: has("git"), optional: true, hint: "Not found — version control features will be skipped." });
checks.push({
  name: "git-lfs",
  ok: has("git") && has("git-lfs"),
  optional: true,
  hint: "Not found — large binary assets (.glb/.fbx/.png/.wav) won't use LFS and will bloat the repo.",
});

// Asset provider keys (presence only — never print values).
const keys = {
  MESHY_API_KEY: !!process.env.MESHY_API_KEY,
  TRIPO_API_KEY: !!process.env.TRIPO_API_KEY,
  ELEVENLABS_API_KEY: !!process.env.ELEVENLABS_API_KEY,
};
const any3d = keys.MESHY_API_KEY || keys.TRIPO_API_KEY;
checks.push({
  name: "3D asset provider key (Meshy or Tripo)",
  ok: any3d,
  optional: true,
  hint: "No 3D key configured — AI mesh generation is disabled; the loop will use primitive placeholders. Set MESHY_API_KEY or TRIPO_API_KEY in the plugin config.",
});
checks.push({
  name: "Audio provider key (ElevenLabs)",
  ok: keys.ELEVENLABS_API_KEY,
  optional: true,
  hint: "No ELEVENLABS_API_KEY — SFX generation disabled.",
});

const required = checks.filter((c) => !c.optional);
const hardFail = required.some((c) => !c.ok);

const lines = ["Lumina doctor — prerequisites:"];
for (const c of checks) {
  const mark = c.ok ? "OK " : c.optional ? "-- " : "XX ";
  lines.push(`  ${mark} ${c.name}${c.ok ? "" : "  → " + c.hint}`);
}
if (hardFail) {
  lines.push("");
  lines.push("One or more REQUIRED prerequisites are missing. Fix these before building.");
}

console.log(lines.join("\n"));
// Non-zero only on hard failure so the session still starts but flags the problem.
process.exit(hardFail ? 1 : 0);
