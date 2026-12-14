# FaceMotion 3D

A browser-first experiment that turns one portrait photo into an interactive, textured 3D facial surface.

## Current MVP
- Upload one JPG, PNG, or WebP portrait.
- Run MediaPipe Face Landmarker in the browser.
- Build a textured triangular facial mesh from detected landmarks.
- Orbit/rotate the face with pointer or touch.
- Apply experimental smile and blink deformations.
- Reset the view and download a PNG snapshot.

> **Reconstruction note:** A single 2D photo does not contain the unseen sides or back of a head. This MVP creates a front-facing 3D facial surface with estimated depth, not a complete photorealistic 360-degree head. Side/back reconstruction is a future milestone.

## Stack
- React + Vite
- Three.js
- MediaPipe Tasks Vision (Face Landmarker)
- Browser-only processing; photos are not uploaded to a server.

## Run locally
```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Use a clear, front-facing, evenly lit photo with one visible face. The first analysis downloads the MediaPipe model into the browser.

## Build
```bash
npm run build
npm run preview
```

## Deploy
Import this repository into Cloudflare Pages:
- Framework preset: **Vite**
- Build command: `npm run build`
- Build output directory: `dist`

## Privacy
Image processing happens locally in the browser. The image is not sent to an application backend. MediaPipe model assets are fetched from Google's public model hosting.

## License
MIT
