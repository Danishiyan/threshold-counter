import { Tracker, crossings, stabilise } from "./core.mjs";
const $ = (id) => document.getElementById(id);
const video = document.querySelector("video"),
  canvas = document.querySelector("canvas");
const progress = document.querySelector("progress"),
  ctx = canvas.getContext("2d");
const inputs = ["X₁", "Y₁", "X₂", "Y₂"].map((text, i) => {
  const label = document.createElement("label"),
    input = document.createElement("input");
  input.type = "number";
  input.min = 0;
  input.onchange = () => {
    const g = gate.slice();
    g[i] = Math.round(Math.max(0, Math.min(+input.max, +input.value)));
    setGate(g);
  };
  label.append(text, input);
  document.querySelector(".coords").append(label);
  return input;
});
let gate = [],
  frames = [],
  events = [],
  busy = false,
  worker,
  url,
  ready = false,
  handle;
const anchor = () => +$("anchor").value;
const status = (text) => ($("status").textContent = text);
const error = (text) => ($("error").textContent = text);
function updateControls() {
  for (const id of ["play", "seek", "run", "controls"])
    $(id).disabled = busy || !ready;
  $("open").disabled = busy;
  $("csv").disabled = !frames.length || busy;
  progress.hidden = !busy;
}
function setGate(g) {
  if (Math.hypot(g[0] - g[2], g[1] - g[3]) >= 12) gate = g;
  inputs.forEach((input, i) => {
    input.max = i % 2 ? canvas.height : canvas.width;
    input.value = gate[i];
  });
  recount();
}
function preset(vertical) {
  const { width: w, height: h } = canvas;
  setGate(
    (vertical
      ? [w / 2, h * 0.95, w / 2, h * 0.05]
      : [w * 0.05, h / 2, w * 0.95, h / 2]
    ).map(Math.round),
  );
}
$("horizontal").onclick = () => preset(false);
$("vertical").onclick = () => preset(true);
$("flip").onclick = () => setGate(gate.slice(2).concat(gate.slice(0, 2)));
$("anchor").onchange = recount;
function move(e) {
  const r = canvas.getBoundingClientRect();
  const x = Math.round(
    canvas.width * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
  );
  const y = Math.round(
    canvas.height * Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
  );
  if (handle == null)
    handle =
      Math.hypot(x - gate[0], y - gate[1]) <
      Math.hypot(x - gate[2], y - gate[3])
        ? 0
        : 2;
  const g = gate.slice();
  g.splice(handle, 2, x, y);
  setGate(g);
}
canvas.onpointerdown = (e) => {
  if (busy) return;
  video.pause();
  canvas.setPointerCapture(e.pointerId);
  move(e);
};
canvas.onpointermove = (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) move(e);
};
canvas.onlostpointercapture = () => (handle = null);
function recount() {
  events = crossings(frames, gate, anchor());
  const count = events.filter((e) => e.direction === "IN").length;
  $("total").textContent = frames.length
    ? "Final · " + count + " IN / " + (events.length - count) + " OUT"
    : "Final totals appear after analysis.";
  $("log").replaceChildren();
  if (!events.length)
    $("log").textContent = frames.length
      ? "No completed crossings at this line."
      : "Select an event after analysis to inspect the crossing.";
  for (const e of events) {
    const btn = document.createElement("button");
    for (const value of [
      e.time.toFixed(2) + " s",
      "Track #" + e.id,
      e.direction,
    ]) {
      const node = document.createElement("div");
      node.textContent = value;
      btn.append(node);
    }
    btn.onclick = () => {
      video.pause();
      video.currentTime = e.time;
    };
    $("log").append(btn);
  }
  render();
}
function render() {
  if (!ready) return;
  const t = video.currentTime;
  $("clock").value = t.toFixed(2) + " / " + video.duration.toFixed(2) + " s";
  $("seek").value = t;
  let n = 0,
    k = 0;
  for (const e of events) {
    if (e.time > t + 0.0001) break;
    if (e.direction === "IN") n++;
    k++;
  }
  $("inside").textContent = n;
  $("outside").textContent = k - n;
  const active = $("log").children[k - 1];
  const old = $("log").querySelector(".active");
  if (old !== active) {
    old?.classList.remove("active");
    active?.classList.add("active");
  }
  const { width: w, height: h } = canvas,
    scale = Math.max(1, w / 740, h / 700);
  ctx.clearRect(0, 0, w, h);
  const frame =
    frames[Math.min(frames.length - 1, Math.floor(t * 10 + 0.0001))];
  ctx.lineWidth = 2 * scale;
  ctx.font = "bold " + Math.round(12 * scale) + "px system-ui";
  function tag(x, y, str, color) {
    const width = ctx.measureText(str).width + 10 * scale;
    x = Math.max(0, Math.min(x, w - width));
    y = Math.min(h, Math.max(y, 19 * scale));
    ctx.fillStyle = color;
    ctx.fillRect(x, y - 19 * scale, width, 19 * scale);
    ctx.fillStyle = "#061e29";
    ctx.fillText(str, x + 5 * scale, y - 5 * scale);
  }
  for (const b of frame?.boxes ?? []) {
    ctx.strokeStyle = "#68fbe2";
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    tag(b.x, b.y, "#" + b.id, "#68fbe2");
    ctx.beginPath();
    ctx.arc(b.x + b.w / 2, b.y + b.h * anchor(), 4 * scale, 0, 7);
    ctx.fillStyle = "#68fbe2";
    ctx.fill();
  }
  const [x, y, X, Y] = gate,
    mx = (x + X) / 2,
    my = (y + Y) / 2;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = "#ffda60";
  ctx.shadowColor = "black";
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(X, Y);
  ctx.stroke();
  for (const [a, b] of [
    [x, y],
    [X, Y],
  ]) {
    ctx.beginPath();
    ctx.arc(a, b, 6 * scale, 0, 7);
    ctx.fill();
  }
  const angle = Math.atan2(Y - y, X - x);
  ctx.translate(mx, my);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 27);
  ctx.moveTo(-7, 20);
  ctx.lineTo(0, 27);
  ctx.lineTo(7, 20);
  ctx.stroke();
  ctx.restore();
  tag(
    mx - (42 * Math.sin(angle) + 11) * scale,
    my + (42 * Math.cos(angle) + 9) * scale,
    "IN",
    "#ffda60",
  );
}
function animate() {
  render();
  if (!video.paused) requestAnimationFrame(animate);
}
video.onplay = () => {
  $("play").textContent = "Pause";
  animate();
};
video.onpause = () => {
  $("play").textContent = "Play";
  render();
};
video.onseeked = render;
$("play").onclick = () => (video.paused ? video.play() : video.pause());
$("seek").oninput = () => {
  video.pause();
  video.currentTime = +$("seek").value;
};
$("browse").onclick = $("open").onclick = () => $("file").click();
$("file").onchange = (e) => {
  load(e.target.files[0]);
  e.target.value = "";
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  load(e.dataTransfer.files[0]);
};
function load(file) {
  if (!file || busy) return;
  error("");
  if (!/\.mp4$/i.test(file.name) || !file.size || file.size > 50 * 1024 * 1024)
    return error("Choose a non-empty MP4 up to 50 MB.");
  video.pause();
  ready = false;
  frames = [];
  events = [];
  updateControls();
  recount();
  $("inside").textContent = $("outside").textContent = "0";
  $("seek").value = 0;
  $("clock").value = "0.00 / 0.00 s";
  $("view").hidden = true;
  $("empty").hidden = false;
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  status("Reading clip…");
  video.onerror = () => {
    error("Cannot decode this clip. Try H.264 in an MP4 container.");
    status("Choose another video.");
  };
  video.onloadeddata = () => {
    if (
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      video.duration > 60.1
    ) {
      error("Use a clip lasting up to 60 seconds.");
      status("Trim the video and try again.");
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    $("view").style.aspectRatio = canvas.width + "/" + canvas.height;
    $("view").style.width =
      "min(100%, " + (62 * canvas.width) / canvas.height + "vh)";
    $("seek").max = video.duration;
    $("view").hidden = false;
    $("empty").hidden = true;
    ready = true;
    preset(false);
    updateControls();
    status(
      canvas.width +
        " × " +
        canvas.height +
        " · Position the line, then analyse.",
    );
  };
  video.src = url;
}
function infer(bitmap) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(Error("Inference timed out. Check the connection and retry.")),
      90000,
    );
    worker.onerror = () => {
      clearTimeout(timer);
      reject(Error("Cannot start the worker. Try current Chrome."));
    };
    worker.onmessage = ({ data }) => {
      clearTimeout(timer);
      if (data.error) reject(Error(data.error));
      else resolve(data);
    };
    worker.postMessage(bitmap, bitmap ? [bitmap] : []);
  });
}
async function seek(t) {
  if (Math.abs(video.currentTime - t) < 0.00001 && !video.seeking) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Video seek failed. Try an H.264 clip.")),
      10000,
    );
    video.addEventListener(
      "seeked",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    video.currentTime = t;
  });
}
$("run").onclick = async () => {
  video.pause();
  busy = true;
  frames = [];
  events = [];
  progress.value = 0;
  updateControls();
  recount();
  error("");
  const start = performance.now(),
    tracker = new Tracker();
  try {
    if (!worker) {
      status("Loading YOLO11n and the CPU runtime…");
      worker = new Worker("./detect.mjs", { type: "module" });
      await infer(null);
    }
    const samples = Math.ceil(video.duration * 10 - 1e-6);
    for (let i = 0; i < samples; i++) {
      const time = i / 10;
      await seek(time);
      const boxes = tracker.update(
        await infer(await createImageBitmap(video)),
        time,
      );
      frames.push({ time, boxes });
      events = crossings(frames, gate, anchor());
      progress.value = (i + 1) / samples;
      status("Preview · " + (i + 1) + " / " + samples + " samples");
      render();
    }
    frames = stabilise(frames);
    await seek(0);
    status(
      "Complete · " +
        ((performance.now() - start) / 1000).toFixed(1) +
        " s · CPU / WASM · " +
        samples +
        " samples",
    );
  } catch (e) {
    worker?.terminate();
    worker = null;
    frames = [];
    error(e.message);
    status("Processing interrupted. Retry or choose another clip.");
  } finally {
    busy = false;
    updateControls();
    recount();
  }
};
$("csv").onclick = () => {
  const data = [
    "seconds,track,direction,x1,y1,x2,y2,anchor",
    ...events.map((e) =>
      [e.time, e.id, e.direction, ...gate, anchor()].join(","),
    ),
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([data.join("\n")], { type: "text/csv" }),
  );
  link.download = "crossings.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
recount();
