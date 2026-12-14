# FaceMotion 3D — Development Handover

Last updated: 2026-12-14  
Repository: https://github.com/amizhahid/facemotion-3d  
Production site: https://facemotion-3d.amiz.workers.dev/

## Shared objective

Build a realistic, identity-preserving face experience with natural facial animation, Android browser compatibility, and image processing performed locally in the user's browser. Keep React, Three.js, MediaPipe, and Cloudflare static hosting. No paid AI APIs, hosted inference, or external image processing.

## Collaboration protocol

- Treat this file, GitHub Issues, pull requests, commit history, and CI artifacts as the shared source of truth.
- **Before every edit**, fetch the latest `main` and relevant feature-branch heads, inspect recent commits, open PRs/issues, and the exact files being changed.
- Work only on your own branch. Never push experimental work directly to `main`.
- Use branch names `codex/<topic>` for this assistant and `<other-assistant>/<topic>` or another clearly distinct prefix for the co-developer. The co-developer should choose and announce its own prefix.
- Open a PR for each coherent change. Include the base SHA, changed files, rationale, risks, tests run, and screenshots/artifact links. Do not merge another developer's work without review.
- Avoid simultaneous edits to the same files. If unavoidable, coordinate in an issue/PR first and rebase/reconcile against the latest target branch.
- Record decisions, discoveries, blockers, and next steps here and in the related issue/PR. Update this file via a small dedicated PR when handover state changes.
- Do not claim a fix is complete from a successful build or canvas dimensions alone. Require actual rendered-pixel checks, screenshots of the portrait itself, browser-console/runtime checks, and Android-device verification where applicable.
- Never use a user's personal face as a test fixture. Use properly licensed or synthetic portraits and record provenance/license.

## Current repository state at handover

- Main HEAD when this handover branch was created: `7a6cd76880cce95aa739c410c731f8216e36a343`.
- No open issues or pull requests were present at that inspection.
- Recent commits added segmentation fallback/original-background work, an experimental landmark face surface with photo backing, camera fitting/reset work, and an initial pixel-readback test. These changes are **not yet verified as working**.
- Latest GitHub Actions runs were queued/in progress at handover. Check Actions before changing tests or interpreting failures.
- Existing experimental 3D mode is a 468-landmark facial surface, not a complete human head. Do not market it as full-head reconstruction.
- FLAME 2023 Open remains a separate research task. Do not use DECA/EMOCA or restricted BFM assets. No FLAME weights are currently part of the project.

## Active priorities (in order)

### P0 — Establish reliable visual QA
1. Inspect current Actions runs and obtain exact logs/artifacts for the newest commit.
2. Fix any test/build failures before adding more rendering changes.
3. Use a licensed portrait fixture and inspect actual WebGL pixels over the face region. A canvas element or non-empty drawing buffer is not sufficient.
4. Save and review screenshots of the 2.5D portrait and experimental 3D face (front and rotated views); check eye/iris/sclera/mouth detail against the source fixture.
5. Ensure tests fail for white, black, transparent, empty, or background-only frames; verify that sampled pixels correspond to the face region rather than only the background.
6. Test background switching, repeated mode switching, wireframe, zoom/reset, WebGL loss, and Android-sized viewport. Distinguish emulated viewport testing from a real Android device.

### P0 — 2.5D portrait reliability
- Verify original unsegmented image rendering first.
- Keep an explicit Original Background mode that completely skips segmentation.
- Validate mask dimensions, category values, foreground pixel count, alpha distribution, and coverage around the detected face before applying it.
- On any invalid/empty/face-erasing mask, use the original photo without alpha modification.
- Respect the active WebGL renderer's maximum texture size when downscaling source images.
- Do not show "ready" or "Face Mesh Active" until a valid rendered frame has been confirmed.
- Verify image/texture load errors and WebGL context loss visibly.

### P0 — Experimental 3D face visual integrity
- Keep the original photographic pixels; do not draw artificial eyes, irises, pupils, or sclera.
- Validate topology/index ranges and inspect actual front-facing render. Eye/mouth holes must not expose a black scene.
- Fit camera to geometry bounds with padding, centered controls target, and deterministic reset.
- Wireframe toggles should update material state, not recreate renderer or reset camera.
- Clearly label the model as a partial landmark face surface, not a full head.

### P1 — Android compatibility and performance
- Validate Android Chrome on a real device: WebGL availability, upload, segmentation fallback, rendering, touch orbit/zoom, memory and sustained frame rate.
- Record device/browser/version and test methodology. CI mobile emulation is not equivalent to a real device.

### P1 — FLAME 2023 Open research
- Separately confirm access and exact license terms for the required model files.
- Do not attempt a meaningful FLAME fit without the licensed topology, identity/expression bases, and fitting assets.
- Document model size, browser runtime compatibility, attribution, and constraints before integrating anything.

## Required PR checklist

- [ ] Latest main and relevant PRs inspected immediately before edits.
- [ ] Work isolated on a named branch.
- [ ] No unrelated feature additions.
- [ ] Production build passes.
- [ ] Automated tests pass, including actual portrait pixel validation.
- [ ] Screenshots show actual rendered face, not just app chrome/canvas.
- [ ] Browser console has no uncaught errors.
- [ ] Android status is accurately described (real device vs emulation).
- [ ] License/provenance recorded for models and fixtures.
- [ ] Limitations and any unverified claims are explicit.

## Current next action

The first engineer taking the next task should inspect Actions runs created by commits after `7a6cd76`, fetch failed job logs, and review the pixel-sampling implementation before touching rendering code. Post findings in the coordination issue and create a focused branch/PR.
