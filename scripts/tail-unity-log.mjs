#!/usr/bin/env node
// Tails the Unity Editor log and prints only interesting lines (errors/warnings/exceptions).
// Each printed line is delivered to the session by the Lumina monitor, so compile + runtime
// failures surface without the agent having to poll. Cross-platform log-path resolution.
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { createReadStream, existsSync, statSync, watchFile } from "node:fs";

function unityLogPath() {
  // Allow override for non-standard installs / CI.
  if (process.env.UNITY_LOG_PATH) return process.env.UNITY_LOG_PATH;
  const home = homedir();
  switch (platform()) {
    case "win32":
      return join(process.env.LOCALAPPDATA || join(home, "AppData", "Local"), "Unity", "Editor", "Editor.log");
    case "darwin":
      return join(home, "Library", "Logs", "Unity", "Editor.log");
    default:
      return join(home, ".config", "unity3d", "Editor.log");
  }
}

const LOG = unityLogPath();
const INTERESTING = /(error|exception|warning|failed|CS\d{4}|NullReference|stack trace)/i;

function emit(line) {
  const t = line.trim();
  if (t && INTERESTING.test(t)) console.log(`[unity] ${t}`);
}

let offset = 0;

function readFrom(pos) {
  return new Promise((resolve) => {
    const stream = createReadStream(LOG, { start: pos, encoding: "utf8" });
    let buf = "";
    stream.on("data", (chunk) => (buf += chunk));
    stream.on("end", () => {
      const lines = buf.split(/\r?\n/);
      for (const l of lines) emit(l);
      resolve(pos + Buffer.byteLength(buf, "utf8"));
    });
    stream.on("error", () => resolve(pos));
  });
}

async function start() {
  if (!existsSync(LOG)) {
    console.log(`[unity] Editor log not found yet at ${LOG} — waiting for the Unity Editor to start.`);
  } else {
    offset = statSync(LOG).size; // start at the tail; we only care about new lines.
  }

  watchFile(LOG, { interval: 1500 }, async (curr, prev) => {
    if (!existsSync(LOG)) return;
    if (curr.size < prev.size) offset = 0; // log rotated/truncated
    if (curr.size > offset) offset = await readFrom(offset);
  });
}

start();
// Keep the process alive for the monitor.
process.stdin.resume();
