// Meshy provider: text -> 3D mesh (GLB) with PBR textures.
// API reference: https://docs.meshy.ai/  (endpoints/fields may drift — adjust if Meshy changes them.)
import { fetchJson, pollUntil, downloadTo } from "./util.js";

const BASE = "https://api.meshy.ai/openapi";

function authHeaders(key) {
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/**
 * Generate a 3D model from text. Two-stage (preview -> refine) is collapsed here to a single
 * preview-quality call for loop speed; pass refine:true for production assets.
 * Returns { localPath, taskId, modelUrl }.
 */
export async function meshyTextTo3D({ key, prompt, outPath, artStyle = "realistic", refine = false }) {
  if (!key) throw new Error("MESHY_API_KEY is not configured.");

  const created = await fetchJson(`${BASE}/v2/text-to-3d`, {
    method: "POST",
    headers: authHeaders(key),
    body: JSON.stringify({
      mode: "preview",
      prompt,
      art_style: artStyle,
      should_remesh: true,
    }),
  });
  const previewId = created.result || created.id;
  if (!previewId) throw new Error(`Unexpected Meshy response: ${JSON.stringify(created).slice(0, 300)}`);

  let taskId = previewId;
  const previewTask = await pollTask(key, previewId);

  if (refine) {
    const refined = await fetchJson(`${BASE}/v2/text-to-3d`, {
      method: "POST",
      headers: authHeaders(key),
      body: JSON.stringify({ mode: "refine", preview_task_id: previewId }),
    });
    taskId = refined.result || refined.id || previewId;
    await pollTask(key, taskId);
  }

  const finalTask = refine ? await pollTask(key, taskId) : previewTask;
  const modelUrl = finalTask?.model_urls?.glb || finalTask?.model_url;
  if (!modelUrl) throw new Error("Meshy task finished but returned no GLB URL.");

  const localPath = await downloadTo(modelUrl, outPath);
  return { localPath, taskId, modelUrl };
}

async function pollTask(key, id) {
  return pollUntil(async () => {
    const task = await fetchJson(`${BASE}/v2/text-to-3d/${id}`, { headers: authHeaders(key) });
    const status = task.status;
    if (status === "SUCCEEDED") return { done: true, value: task };
    if (status === "FAILED" || status === "CANCELED") {
      throw new Error(`Meshy task ${id} ${status}: ${task.task_error?.message || "unknown error"}`);
    }
    return { done: false };
  });
}
