# FaceMotion 3D

A browser-first experiment that turns one portrait photo into an interactive, textured 3D facial surface.

## Current MVP
- Upload one JPG, PNG, or WebP portrait (up to 12 MB).
- Run MediaPipe Face Landmarker in the browser.
- Build a textured triangular facial mesh from detected landmarks.
- Rotate the face with pointer or touch; zoom with the mouse wheel or trackpad.
- Adjust experimental smile and blink deformations.
- Use quick expression presets.

> **Reconstruction note:** A single 2D photo does not contain the unseen sides or back of a head. This MVP creates a front-facing 3D facial surface with estimated depth, not a complete photorealistic 360-degree head. Expression deformation is experimental and does not yet provide production-grade facial rigging.

## Stack
- React + Vite
- Three.js
- MediaPipe Tasks Vision (Face Landmarker)
- Delaunator triangulation
- Browser-first processing; the uploaded photo is not sent to an application backend.

## Run locally
```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Use a clear, front-facing, evenly lit photo with one visible face. The first analysis downloads the MediaPipe model and WASM runtime from their public hosting locations.

## Production build
```bash
npm run build
npm run preview
```

## Deploy with Cloudflare Pages
1. Create a Pages project and connect this GitHub repository.
2. Select **Vite** as the framework preset.
3. Set the build command to `npm run build`.
4. Set the build output directory to `dist`.
5. Deploy.

No server-side secrets or paid AI API keys are required for this MVP.

## Privacy
Photo decoding, landmark detection, and mesh generation happen in the browser. Face photos are not uploaded to an application server. The MediaPipe runtime and model are fetched from public CDNs/model hosting.

## License
MIT. See [LICENSE](./LICENSE).
