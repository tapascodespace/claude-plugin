// Tripo provider: fast text/image -> 3D. Alternative to Meshy.
// API reference: https://platform.tripo3d.ai/docs  (endpoints/fields may drift.)
import { fetchJson, pollUntil, downloadTo } from "./util.js";

const BASE = "https://api.tripo3d.ai/v2/openapi";

function authHeaders(key) {
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/** Generate a 3D model from text. Returns { localPath, taskId, modelUrl }. */
export async function tripoTextTo3D({ key, prompt, outPath }) {
  if (!key) throw new Error("TRIPO_API_KEY is not configured.");

  const created = await fetchJson(`${BASE}/task`, {
    method: "POST",
    headers: authHeaders(key),
    body: JSON.stringify({ type: "text_to_model", prompt }),
  });
  const taskId = created?.data?.task_id || created?.task_id;
  if (!taskId) throw new Error(`Unexpected Tripo response: ${JSON.stringify(created).slice(0, 300)}`);

  const task = await pollUntil(async () => {
    const r = await fetchJson(`${BASE}/task/${taskId}`, { headers: authHeaders(key) });
    const status = r?.data?.status;
    if (status === "success") return { done: true, value: r.data };
    if (status === "failed" || status === "cancelled" || status === "banned") {
      throw new Error(`Tripo task ${taskId} ${status}.`);
    }
    return { done: false };
  });

  const modelUrl =
    task?.output?.pbr_model || task?.output?.model || task?.result?.pbr_model?.url || task?.result?.model?.url;
  if (!modelUrl) throw new Error("Tripo task finished but returned no model URL.");

  const localPath = await downloadTo(modelUrl, outPath);
  return { localPath, taskId, modelUrl };
}
