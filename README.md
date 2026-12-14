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
- Use MediaPipe blendshape coefficients and facial transformation matrices as inputs to experimental expression/pose controls.
- Optionally segment the person locally in the browser to replace the background; if segmentation cannot load, the original background is retained.
- Provide experimental smile, eyelid-compression blink and subtle idle movement controls.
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
