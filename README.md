# Threshold

[Open the counter](https://danishiyan.github.io/threshold-counter/) · [Source](https://github.com/Danishiyan/threshold-counter)

Count completed entries and exits across a finite line in a fixed-camera recording. Review an event at its timestamp, change the line without repeating inference, or export a CSV of confirmations. All video decoding and inference happen in the browser. No upload endpoint, analytics, GPU or API key.

## Review a clip

1. Use current desktop Chrome. Choose a browser-decodable MP4 (H.264 recommended, up to 50 MiB and 60 seconds). Short 720p excerpts work best. Use footage you have permission to process.
2. Drag the yellow ends across the walking path or enter pixel coordinates from the top left. The arrow points IN. Use **Flip IN** to swap directions. Place the gate where bodies remain visible on either side. For vertical gates, try **Centre**. For a ground threshold with visible shoes, try **Feet**.
3. Select **Analyse video**. The first run loads approximately 22 MB of model and runtime assets. Keep the tab active. The progress preview is provisional. Once complete, the playhead returns to zero with final totals under the running counters.
4. Play, scrub or click a log row to inspect the confirming frame. Editing a line or track point recomputes all events immediately. Export CSV includes elapsed seconds, track ID, direction, both endpoints and the anchor fraction. Choosing another clip starts a new session.

## Design

- [Detector](docs/detect.mjs) runs a pretrained Ultralytics YOLO11n in a module worker with ONNX Runtime Web 1.22.0, one WebAssembly CPU thread. Each 100 ms sample is letterboxed to 640 square, converted to RGB CHW floats and mapped back to source pixels. Retain COCO person scores ≥ 0.13, suppress duplicate boxes above 0.5 IoU, cap at 100. The nano model keeps download and CPU cost manageable. No custom training.
- [Tracker](docs/core.mjs) predicts each box using smoothed centre velocity and matches detections by minimum-cost assignment with unmatched slots. Cost combines predicted overlap, relative displacement and scale change. Scores ≥ 0.32 may start a track. A second, stricter pass can associate weaker boxes with remaining tracks. A gap over 0.65 s expires the ID. Predictions help matching but never create events. This is a custom tracker inspired by [ByteTrack](https://arxiv.org/abs/2110.06864), without appearance embeddings or a Kalman filter.
- [Playback](docs/app.mjs) stores only timestamped boxes and a local video object URL. A centred median over up to five contiguous observations reduces partial-occlusion spikes after the last frame. The same filtered boxes drive playback and final counts. Timeline counts derive from confirmed events up to the playhead, so seeking backwards reverses the totals correctly.

### Crossing rule

For endpoints A,B and track point P (horizontal midpoint, 85% down the box by default), take signed distance cross(B−A,P−A)/|B−A|. Positive is IN in image coordinates. First establish a side outside a band of 5% of box height, clamped to 3–22 pixels. Interpolate the zero crossing between successive observations and reject intersections outside the endpoints. Confirm on the second consecutive observation beyond the band on the opposite side. The logged time is confirmation time. A reversal requires an excursion of at least 1.8 band widths after the last counted crossing. Someone entering and later leaving can therefore generate both events. A first sighting, a turn inside the band or walking around an endpoint does not count.

## Reproduce locally

Serve the included static files from an HTTP origin. Opening index.html as a local file will not load module workers.

~~~sh
python3 -m http.server 8712 --bind 127.0.0.1 --directory docs
# Open http://127.0.0.1:8712/
# In another terminal with Node 22+ and Google Chrome installed
npm ci
npm test
node tests/browser.mjs /path/to/one.mp4 /path/to/two.mp4
~~~

The browser test writes screenshots next to local input files. Do not publish private clips or screenshots. To recreate the bundled model in a separate Python 3.12 environment, install ultralytics==8.3.228 and onnx==1.17.0 and run:

~~~python
from ultralytics import YOLO
YOLO("yolo11n.pt").export(format="onnx", opset=17, imgsz=640, simplify=False)
~~~

Copy yolo11n.onnx into docs. Runtime files come from node_modules/onnxruntime-web/dist (ort.wasm.min.mjs and the ort-wasm-simd-threaded .mjs and .wasm pair). GitHub Pages serves the docs directory on main. See [third-party notices](docs/NOTICE.txt) and [license](LICENSE).

## Assistance and attribution

OpenAI Codex generated substantial portions of the implementation, including the custom tracking and crossing logic, browser interface, tests and documentation, and assisted with test execution and analysis. Ultralytics supplied the trained detector. ONNX Runtime Web runs the exported model. The crossing state machine, gate editor, timeline and CSV are project-specific code.
