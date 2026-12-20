// Boxes use source pixels, times use seconds. Keep this module free of browser state.
export function iou(a, b) {
  const overlap = (x, w) =>
    Math.max(0, Math.min(a[x] + a[w], b[x] + b[w]) - Math.max(a[x], b[x]));
  const area = overlap("x", "w") * overlap("y", "h");
  return area / (a.w * a.h + b.w * b.h - area);
}

// Rectangular minimum-cost matching. Each row may instead take a dummy column.
function assign(cost) {
  const n = cost.length,
    m = cost[0].length;
  const zeros = (k) => Array(k + 1).fill(0);
  const u = zeros(n),
    v = zeros(m),
    owner = zeros(m),
    prev = zeros(m);
  for (let i = 1; i <= n; i++) {
    owner[0] = i;
    const seen = zeros(m),
      slack = zeros(m).fill(Infinity);
    let j = 0;
    do {
      seen[j] = 1;
      const r = owner[j];
      let step = Infinity,
        next = 0;
      for (let k = 1; k <= m; k++)
        if (!seen[k]) {
          const d = cost[r - 1][k - 1] - u[r] - v[k];
          if (d < slack[k]) {
            slack[k] = d;
            prev[k] = j;
          }
          if (slack[k] < step) {
            step = slack[k];
            next = k;
          }
        }
      for (let k = 0; k <= m; k++) {
        if (seen[k]) {
          u[owner[k]] += step;
          v[k] -= step;
        } else slack[k] -= step;
      }
      j = next;
    } while (owner[j]);
    do {
      const k = prev[j];
      owner[j] = owner[k];
      j = k;
    } while (j);
  }
  return owner.slice(1);
}
const cx = (b) => b.x + b.w / 2,
  cy = (b) => b.y + b.h / 2;
function distance(track, b, t) {
  const { box: a, vx, vy, last } = track,
    dt = Math.min(t - last, 0.4);
  const p = { ...a, x: a.x + vx * dt, y: a.y + vy * dt };
  const dx = (cx(p) - cx(b)) / Math.max(a.w, b.w, 12);
  const dy = (cy(p) - cy(b)) / Math.max(a.h, b.h, 12);
  const scale = Math.abs(Math.log(a.h / b.h));
  if (scale > 0.78 || Math.hypot(dx, dy) > 1.25) return 2;
  return 0.52 * (1 - iou(p, b)) + 0.35 * Math.hypot(dx, dy) + 0.13 * scale;
}
export class Tracker {
  tracks = [];
  serial = 0;
  update(boxes, t) {
    this.tracks = this.tracks.filter((a) => t - a.last <= 0.65);
    const matched = new Set(),
      visible = [];
    const attach = (a, b) => {
      const dt = t - a.last;
      if (dt > 0) {
        const w = a.hits === 1 ? 0.8 : 0.45;
        a.vx += ((cx(b) - cx(a.box)) / dt - a.vx) * w;
        a.vy += ((cy(b) - cy(a.box)) / dt - a.vy) * w;
      }
      a.box = b;
      a.last = t;
      a.hits++;
      visible.push({ ...b, id: a.id });
      matched.add(a);
    };
    // Weak boxes can rescue a track but never initialise one.
    for (const strong of [true, false]) {
      const pool = boxes.filter((b) => b.score >= 0.32 === strong);
      const rows = this.tracks.filter((a) => !matched.has(a));
      const limit = strong ? 0.88 : 0.69;
      const costs = rows.map((a) =>
        pool.map((b) => distance(a, b, t)).concat(rows.map(() => limit)),
      );
      const owners = rows.length && pool.length ? assign(costs) : [];
      pool.forEach((b, i) => {
        if (owners[i]) attach(rows[owners[i] - 1], b);
        else if (strong) {
          const a = { id: ++this.serial, vx: 0, vy: 0, hits: 0, last: t };
          this.tracks.push(a);
          attach(a, b);
        }
      });
    }
    return visible;
  }
}

// Suppress short box-size spikes from partial occlusion. Keep first and last
// observations unchanged and never smooth across a missing sample.
export function stabilise(frames) {
  const tracks = new Map();
  const result = frames.map(({ time, boxes }) => ({
    time,
    boxes: boxes.map((box) => {
      const b = { ...box };
      const track = tracks.get(b.id) ?? [];
      track.push({ time, box, b });
      tracks.set(b.id, track);
      return b;
    }),
  }));
  for (const track of tracks.values()) {
    for (let i = 1; i < track.length - 1; i++) {
      const radius = Math.min(2, i, track.length - i - 1);
      const window = track.slice(i - radius, i + radius + 1);
      if (window.at(-1).time - window[0].time > radius * 0.2 + 0.01) continue;
      for (const key of ["x", "y", "w", "h"]) {
        track[i].b[key] = window.map((o) => o.box[key]).sort((a, b) => a - b)[
          radius
        ];
      }
    }
  }
  return result;
}

// Re-run geometry on cached tracks when the operator moves the gate.
export function crossings(frames, gate, anchor = 0.85) {
  const [x, y, X, Y] = gate,
    dx = X - x,
    dy = Y - y,
    L = Math.hypot(dx, dy);
  if (L < 1) return [];
  const states = new Map(),
    events = [];
  for (const { time, boxes } of frames)
    for (const b of boxes) {
      const px = cx(b) - x,
        py = b.y + anchor * b.h - y;
      const d = (dx * py - dy * px) / L,
        along = (dx * px + dy * py) / L;
      const side = Math.sign(d);
      const margin = Math.max(3, Math.min(22, b.h * 0.05));
      const s = states.get(b.id) ?? { side: 0, streak: 0 };
      states.set(b.id, s);
      // Test the actual interpolated intersection, including inside the dead band.
      if (s.prev && s.prev.d < 0 !== d < 0) {
        const f = s.prev.d / (s.prev.d - d);
        const pos = s.prev.along + f * (along - s.prev.along);
        s.valid = pos >= 0 && pos <= L;
      }
      s.prev = { d, along };
      if (side === s.side) s.extent = Math.max(s.extent, Math.abs(d));
      if (Math.abs(d) < margin || side === s.side) {
        s.streak = 0;
        continue;
      }
      if (!s.side) {
        s.side = side;
        s.extent = Math.abs(d);
        continue;
      }
      // A short excursion caused by box truncation should not immediately re-arm a track.
      if (++s.streak < 2) continue;
      if (s.counted && s.extent < margin * 1.8) continue;
      if (s.valid) {
        events.push({ time, id: b.id, direction: side > 0 ? "IN" : "OUT" });
        s.counted = true;
      } else s.counted = false;
      s.extent = Math.abs(d);
      s.side = side;
      s.streak = 0;
      s.valid = false;
    }
  return events;
}
