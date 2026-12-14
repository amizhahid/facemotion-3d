# FaceMotion 3D

A browser-only portrait animation experiment. The uploaded photo is processed on the visitor's device using MediaPipe Tasks Vision and rendered with Three.js.

## Cost and privacy policy

- **No paid AI models.**
- **No Cloudflare Workers AI calls** (not even optional inference calls).
- **No GPU server, hosted inference endpoint, or paid AI API.**
- Cloudflare is used only to serve the static website.
- Face detection, landmark extraction, mesh generation and animation run in the visitor's browser.
- The uploaded portrait is not sent to an application backend.
- MediaPipe's WASM runtime and model are downloaded from their public CDN/model host and cached by the browser.

This project must not add paid AI services or incur inference charges. Any future optional Cloudflare Workers AI integration must be explicitly verified as free-tier-only, disabled by default, and protected against paid fallback. The current implementation makes no Workers AI requests.

## Current browser MVP

- Upload one JPG, PNG or WebP portrait (up to 12 MB).
- Detect a single face with MediaPipe Face Landmarker.
- Build a continuous photo-textured portrait grid; the full source image remains the texture, avoiding cut-out facial holes.
- Estimate localized facial depth from MediaPipe landmarks and keep the portrait background stationary during subtle depth reprojection.
- Use Face Landmarker for static facial landmarks. Blendshape coefficients and facial transformation matrices are currently disabled because the current renderers do not implement a valid rig that can consume them without corrupting the neutral source image.
- Offer a separate experimental 3D facial surface mode built from MediaPipe's 468-vertex triangulated face topology and per-image 3D landmarks, with camera orbit, zoom and wireframe inspection. This is a real triangulated facial surface, but not a complete skull/head or FLAME-fitted identity model.
- Optionally segment the person locally in the browser to replace the background; if segmentation cannot load, the original background is retained.
- Provide experimental smile, eyelid-compression blink and subtle idle movement controls.
- Offer a separate procedural **Stylized 3D Avatar** mode with an articulated head pivot, independent head drag/turn, eyelid closure, smile/cheek motion and fixed neck/torso/background. This is a generic stylized character, not a personalized reconstruction of the uploaded person.
- Render locally with Three.js.

## Important reconstruction limitation

A single front-facing 2D photograph does not contain the unseen side or back of a person's head. This browser-only MVP remains an estimated 2.5D portrait, not a complete photorealistic 360-degree head. The eyelid and smile deformations are approximations; a single still image cannot reveal hidden eyelid skin, teeth, mouth interior or unseen head surfaces. Strong side turns and anatomically accurate expression changes cannot be guaranteed. Do not present approximate deformation as full 3D reconstruction.

## Stack

- React + Vite
- Three.js
- MediaPipe Tasks Vision Face Landmarker and Image Segmenter
- Browser WebGL and Canvas APIs

The optional background-removal model is Google's MediaPipe Selfie Segmenter (FP16, approximately 250 KB), licensed under Apache 2.0. It runs locally through MediaPipe Image Segmenter. See the [official model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Selfie%20Segmentation.pdf) and [Image Segmenter documentation](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter).

## Development

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

## Cloudflare deployment

- Build command: `npm run build`
- Output directory: `dist`
- For the existing Workers static-assets setup, Wrangler serves the generated `dist` directory as configured in `wrangler.jsonc`.

## License

MIT. See [LICENSE](./LICENSE).

## Reconstruction-engine feasibility review

The following is an engineering assessment of public implementations, not a claim that these models have been benchmarked on this project’s Android test device.

| Technology | What it actually provides | Browser / licensing assessment | Decision |
|---|---|---|---|
| MediaPipe canonical face geometry | A canonical 468-point face topology, metric-space landmarks and a rigid canonical-to-runtime pose transform. It is not an identity reconstruction network. | Existing browser package is usable. The canonical mesh is a rig/geometry reference, not a full head or hair model. | Keep for tracking and fitting references; do not call it personalized 3D reconstruction. |
| LivePortrait | Image-driven portrait animation using a source portrait and driving motion. It is image animation, not a 3D head reconstruction. | Official implementation is PyTorch and expects multiple learned checkpoints plus InsightFace detection assets. The reported core neural modules total about 500 MB (3.3 + 108 + 212 + 174 + 2.3 MB), before detector assets and runtime. Its code is MIT, but its README warns that InsightFace model weights are non-commercial research only. No official Android-browser ONNX/WebGPU deployment is supplied. | Do not integrate into this browser-only build without a verified browser export, model licensing clearance and device benchmarks. |
| FLAME | A parametric head model with identity shape, expression and pose parameters. It is geometry, not a single-image fitting network. | FLAME 2023 Open is CC-BY-4.0; older FLAME releases remain under a non-commercial research license. The model requires a separate fitting/parameter-estimation method. | Best candidate for a future genuine 3D face rig, using only the Open model and a separately licensed browser-compatible fitter. |
| DECA | Single-image detailed 3D face reconstruction and animation, built around FLAME. | Official code and model are restricted to non-commercial scientific research. PyTorch reference implementation; no supported Android-browser package is provided. | Excluded from this public product. |
| EMOCA | Single-image 3D face reconstruction emphasizing expression and emotion. | Official code and model are restricted to non-commercial scientific research. PyTorch reference implementation; no supported Android-browser package is provided. | Excluded from this public product. |
| 3DDFA-V2 | Dense 3D face alignment / 3D morphable-model parameter regression; repository includes ONNX Runtime support. | Repository is MIT-licensed, but its official implementation is Python/PyTorch with native rendering components. ONNX support does not itself establish that its model exports run correctly in ONNX Runtime Web or Android Chrome. | Most practical candidate for a later browser port, pending weight/operator audit, export, and Android measurements. |
| ONNX Runtime Web | A browser inference runtime, not a reconstruction model. | WASM is supported on Android Chrome; WebGPU is supported on compatible Chromium Android versions (documented minimum Chrome 121 for Android). GPU execution supports a subset of operators, so each exported model must be tested. | Use only after a candidate model is exported and operator compatibility is verified. |

### Consequence for the current release

There is no verified, suitably licensed, ready-to-run neural portrait reconstruction model in this repository. Adding ONNX Runtime Web alone would not create one. The current FaceStudio remains a lightweight 2.5D fallback. The separate experimental mode builds a real, open-front facial surface from MediaPipe's 3D landmarks and canonical triangulation; it is not a complete head because there is no skull, ears, scalp or unseen back surface. The 3D surface uses estimated per-image landmark depth and original-photo UV coordinates, not FLAME identity coefficients.

**FLAME 2023 Open blocker:** the official license permits use under CC-BY, but the official Downloads link redirects to the FLAME account sign-in page. This environment has no registered FLAME account or authorized model download. The licensed model asset and its blendshape basis are therefore not available to fit, convert or redistribute in this commit. We have not substituted restricted DECA/EMOCA assets or 3DDFA-V2's modified BFM2009 model (academic-only use). A FLAME numerical fitter cannot be honestly implemented without the actual licensed model basis and topology.

No FLAME weights have been downloaded, added to the public repository, or executed on Android. The MediaPipe-only surface's Android frame rate and memory use remain **unmeasured** until run on a physical Android Chrome device.
