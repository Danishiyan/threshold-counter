import * as ort from "./ort.wasm.min.mjs";
import { iou } from "./core.mjs";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL(".", self.location.href).href;
const size = 640,
  plane = size * size;
const ctx = new OffscreenCanvas(size, size).getContext("2d", {
  willReadFrequently: true,
});
const input = new Float32Array(plane * 3);
let session;
async function detect(image) {
  const s = Math.min(size / image.width, size / image.height);
  const w = image.width * s,
    h = image.height * s,
    x = (size - w) / 2,
    y = (size - h) / 2;
  ctx.fillStyle = "#727272";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(image, x, y, w, h);
  image.close();
  const pixels = ctx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < plane; i++) {
    input[i] = pixels[i * 4] / 255;
    input[i + plane] = pixels[i * 4 + 1] / 255;
    input[i + 2 * plane] = pixels[i * 4 + 2] / 255;
  }
  const tensor = new ort.Tensor("float32", input, [1, 3, size, size]);
  const result = await session.run({ [session.inputNames[0]]: tensor });
  const out = result[session.outputNames[0]],
    n = out.dims[2],
    a = out.data;
  const candidates = [];
  for (let i = 0; i < n; i++) {
    const score = a[4 * n + i]; // COCO person
    if (score < 0.13) continue;
    const bw = a[2 * n + i],
      bh = a[3 * n + i],
      left = Math.max(0, a[i] - bw / 2 - x),
      top = Math.max(0, a[n + i] - bh / 2 - y);
    const right = Math.min(w, a[i] + bw / 2 - x),
      bottom = Math.min(h, a[n + i] + bh / 2 - y);
    if (right > left && bottom > top)
      candidates.push({
        score,
        x: left / s,
        y: top / s,
        w: (right - left) / s,
        h: (bottom - top) / s,
      });
  }
  tensor.dispose();
  out.dispose();
  const kept = [];
  for (const b of candidates.sort((a, b) => b.score - a.score)) {
    if (!kept.some((k) => iou(b, k) > 0.5)) kept.push(b);
    if (kept.length >= 100) break;
  }
  return kept;
}
self.onmessage = async ({ data }) => {
  try {
    if (!session)
      session = await ort.InferenceSession.create(
        new URL("yolo11n.onnx", location.href).href,
        { executionProviders: ["wasm"] },
      );
    postMessage(data ? await detect(data) : true);
  } catch (e) {
    postMessage({ error: e.message });
  }
};
