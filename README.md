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
- Build a textured 468-landmark facial surface using canonical MediaPipe face topology.
- Keep the full original portrait visible.
- Provide experimental smile, blink and subtle idle movement controls.
- Render locally with Three.js.

## Important reconstruction limitation

A single front-facing 2D photograph does not contain the unseen side or back of a person's head. This browser-only MVP is a 2.5D facial surface with estimated depth, not a complete photorealistic 360-degree head. Strong side turns and anatomically accurate expression changes cannot be guaranteed from this input alone. Do not present approximate deformation as full 3D reconstruction.

## Stack

- React + Vite
- Three.js
- MediaPipe Tasks Vision Face Landmarker
- Browser WebGL and Canvas APIs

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
