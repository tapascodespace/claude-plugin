// ElevenLabs provider: text -> sound effect (mp3). Used for SFX and short stingers.
// API reference: https://elevenlabs.io/docs/api-reference/sound-generation
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ENDPOINT = "https://api.elevenlabs.io/v1/sound-generation";

/** Generate a sound effect from a text prompt. Returns { localPath }. */
export async function elevenLabsSfx({ key, prompt, outPath, durationSeconds }) {
  if (!key) throw new Error("ELEVENLABS_API_KEY is not configured.");

  const body = { text: prompt };
  if (durationSeconds) body.duration_seconds = durationSeconds;

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ElevenLabs HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, buf);
  return { localPath: outPath };
}
