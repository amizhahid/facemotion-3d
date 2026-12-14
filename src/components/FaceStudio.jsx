import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FACEMESH_TESSELATION } from '../face-mesh-triangulation.js';

const EYES = [
  { corners: [33, 133], upper: [159, 158, 157, 160], lower: [145, 153, 154, 144] },
  { corners: [362, 263], upper: [386, 387, 385, 388], lower: [374, 380, 381, 373] }
];
const MOUTH_RING = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78];
const FACE_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dist = (a, b) => Math.hypot((a.x - b.x) * 1.25, a.y - b.y);

function gaussianWeights(points, ids, radius) {
  const anchors = ids.map(i => points[i]).filter(Boolean);
  return points.slice(0, 468).map(p => {
    const d = Math.min(...anchors.map(q => dist(p, q)));
    return Math.exp(-Math.pow(d / radius, 2));
  });
}

// Build independent, non-accumulating expression shapes. The texture remains
// attached to the facial surface, so the eye and mouth regions move with it.
function buildExpressionTargets(geometry, points, width, height) {
  const base = geometry.attributes.position.array;
  const eyes = EYES.map(eye => {
    const upper = eye.upper.map(i => points[i]);
    const lower = eye.lower.map(i => points[i]);
    const centerY = (upper.reduce((v, p) => v + p.y, 0) / upper.length +
      lower.reduce((v, p) => v + p.y, 0) / lower.length) / 2;
    const a = points[eye.corners[0]], b = points[eye.corners[1]];
    const radius = Math.max(0.025, dist(a, b) * 0.58);
    return {
      centerY,
      upper: gaussianWeights(points, eye.upper, radius),
      lower: gaussianWeights(points, eye.lower, radius)
    };
  });
  const mouth = gaussianWeights(points, MOUTH_RING, 0.068);
  const corners = [61, 291].map(id => gaussianWeights(points, [id], 0.075));
  const blink = new Float32Array(base.length);
  const smile = new Float32Array(base.length);

  for (let i = 0; i < points.length; i++) {
    const k = i * 3, p = points[i], x = base[k], y = base[k + 1], z = base[k + 2];
    let blinkY = 0;
    for (const eye of eyes) {
      const targetY = (0.5 - eye.centerY) * height;
      const weight = clamp((eye.upper[i] + eye.lower[i]) * 1.08);
      blinkY += (targetY - y) * weight;
    }
    blink[k] = x;
    blink[k + 1] = y + blinkY;
    blink[k + 2] = z + (eyes[0].upper[i] + eyes[0].lower[i] + eyes[1].upper[i] + eyes[1].lower[i]) * 0.008;

    const left = corners[0][i], right = corners[1][i], mouthWeight = mouth[i];
    const lift = (left + right) * height * 0.050;
    const horizontal = (right - left) * width * 0.012;
    const inner = mouthWeight * height * (Math.abs(p.x - 0.5) < 0.035 ? -0.004 : 0.004);
    const cheek = Math.max(0, mouthWeight - Math.max(left, right)) * height * 0.012;
    smile[k] = x + horizontal;
    smile[k + 1] = y + lift + inner + cheek;
    smile[k + 2] = z + mouthWeight * 0.012;
  }

  const blinkTarget = new THREE.Float32BufferAttribute(blink, 3);
  blinkTarget.name = 'blink';
  const smileTarget = new THREE.Float32BufferAttribute(smile, 3);
  smileTarget.name = 'smile';
  geometry.morphAttributes.position = [blinkTarget, smileTarget];
  geometry.morphTargetsRelative = false;
}

function makeGeometry(landmarks, width, height) {
  const points = landmarks.slice(0, 468);
  const positions = [], uvs = [], colors = [];
  for (const p of points) {
    const x = (p.x - 0.5) * width;
    const y = (0.5 - p.y) * height;
    const nx = (p.x - 0.5) / 0.245, ny = (p.y - 0.49) / 0.32;
    // Give the facial plane a gentle convex profile; nose landmarks carry
    // additional depth from MediaPipe's relative Z values.
    const dome = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const z = -p.z * width * 0.62 + dome * 0.085;
    const edge = Math.sqrt(nx * nx + ny * ny);
    const alpha = 1 - smooth(0.94, 1.075, edge);
    positions.push(x, y, z);
    uvs.push(p.x, 1 - p.y);
    colors.push(1, 1, 1, alpha);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(FACEMESH_TESSELATION);
  geometry.computeVertexNormals();
  return geometry;
}

function sampleSkinColor(image, points) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const samples = [points[50], points[280], points[123], points[352], points[10]].filter(Boolean);
  const rgb = [0, 0, 0];
  let count = 0;
  for (const p of samples) {
    const x = clamp(Math.round(p.x * canvas.width), 0, canvas.width - 1);
    const y = clamp(Math.round(p.y * canvas.height), 0, canvas.height - 1);
    const pixel = ctx.getImageData(x, y, 1, 1).data;
    if (pixel[3] > 0) { rgb[0] += pixel[0]; rgb[1] += pixel[1]; rgb[2] += pixel[2]; count++; }
  }
  if (!count) return new THREE.Color('#c58f78');
  return new THREE.Color((rgb[0] / count) / 255, (rgb[1] / count) / 255, (rgb[2] / count) / 255);
}

function createHeadVolume(group, faceWidth, faceHeight, skinColor) {
  // A softly shaded ellipsoid gives the single-photo face estimated side and
  // cranium volume. It is deliberately described as 2.5D, not unseen anatomy.
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.88, metalness: 0 })
  );
  // Keep the generic cranium behind the photographed facial surface.
  // A deeper shell in front of the texture causes pale eye/mouth patches.
  head.scale.set(faceWidth * 0.54, faceHeight * 0.55, faceWidth * 0.19);
  head.position.set(0, 0, -faceWidth * 0.13);
  group.add(head);

  const earGeometry = new THREE.SphereGeometry(1, 24, 20);
  const earMaterial = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeometry, earMaterial);
    ear.scale.set(faceWidth * 0.075, faceHeight * 0.105, faceWidth * 0.075);
    ear.position.set(side * faceWidth * 0.515, -faceHeight * 0.015, -faceWidth * 0.045);
    group.add(ear);
  }

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(faceWidth * 0.19, faceWidth * 0.22, faceHeight * 0.38, 32),
    new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.92 })
  );
  neck.position.set(0, -faceHeight * 0.53, -faceWidth * 0.16);
  group.add(neck);

  // Upper torso and shoulders, sized relative to the detected face so the
  // portrait is framed as a bust rather than a floating head.
  const shoulders = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.94 })
  );
  shoulders.scale.set(faceWidth * 1.18, faceHeight * 0.34, faceWidth * 0.34);
  shoulders.position.set(0, -faceHeight * 0.91, -faceWidth * 0.13);
  group.add(shoulders);
}

export default function FaceStudio({ photo, landmarks, smile, blink, turn = 0, autoAnimate = false, background = 'white' }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ smile, blink, turn, autoAnimate });
  useEffect(() => { stateRef.current = { smile, blink, turn, autoAnimate }; }, [smile, blink, turn, autoAnimate]);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return undefined;
    let disposed = false, frame = 0, observer;
    const resources = [];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(background === 'white' ? '#ffffff' : '#b9d9f5');
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffeadc, 0x34364b, 1.65));
    const key = new THREE.DirectionalLight(0xffe4d2, 1.7);
    key.position.set(-2.5, 3.5, 5); scene.add(key);
    const fill = new THREE.DirectionalLight(0xb8c9ff, 0.55);
    fill.position.set(3, 0.5, 2); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffc49a, 1.15);
    rim.position.set(0, 2, -3); scene.add(rim);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.07;
    controls.enablePan = false; controls.enableRotate = false; controls.enableZoom = true;
    controls.minDistance = 2; controls.maxDistance = 8;

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const height = 2.8, width = height * aspect;
      const points = landmarks.slice(0, 468);
      const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
      const minY = Math.min(...points.map(p => p.y)), maxY = Math.max(...points.map(p => p.y));
      const faceWidth = (maxX - minX) * width;
      const faceHeight = (maxY - minY) * height;
      const centerX = ((minX + maxX) / 2 - 0.5) * width;
      const centerY = (0.5 - (minY + maxY) / 2) * height;

      const faceGroup = new THREE.Group();
      faceGroup.position.set(centerX, centerY, 0.02);
      scene.add(faceGroup);
      const skinColor = sampleSkinColor(image, points);
      createHeadVolume(faceGroup, faceWidth, faceHeight, skinColor);

      const faceTexture = new THREE.Texture(image);
      faceTexture.colorSpace = THREE.SRGBColorSpace;
      faceTexture.needsUpdate = true;
      resources.push(faceTexture);
      const geometry = makeGeometry(landmarks, width, height);
      resources.push(geometry);
      const material = new THREE.MeshBasicMaterial({
        map: faceTexture,
        vertexColors: true,
        vertexAlphas: true,
        transparent: false,
        depthWrite: true,
        side: THREE.DoubleSide,
        toneMapped: false
      });
      resources.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      // Place the photo-mapped facial surface in front of the cranium shell.
      // MediaPipe's nose depth still supplies local relief across the surface.
      mesh.position.set(-centerX, -centerY, faceWidth * 0.19);
      faceGroup.add(mesh);

      buildExpressionTargets(geometry, points, width, height);
      mesh.updateMorphTargets();
      const blinkIndex = mesh.morphTargetDictionary.blink;
      const smileIndex = mesh.morphTargetDictionary.smile;

      const resize = () => {
        const w = host.clientWidth || 640, h = host.clientHeight || 500;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const fov = THREE.MathUtils.degToRad(camera.fov);
        camera.position.set(0, 0, Math.max(
          faceHeight * 1.72 / (2 * Math.tan(fov / 2)),
          faceWidth * 2.75 / (2 * Math.tan(fov / 2) * camera.aspect)
        ) * 1.12);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
      };
      observer = new ResizeObserver(resize);
      observer.observe(host);
      resize();

      const clock = new THREE.Clock();
      let nextBlink = 2.1, blinkStart = -10, nextSmile = 5.5, smileStart = -10;
      let currentYaw = 0, currentBlink = 0, currentSmile = 0;
      const animate = () => {
        if (disposed) return;
        frame = requestAnimationFrame(animate);
        const t = clock.getElapsedTime(), state = stateRef.current;
        if (t > nextBlink) { blinkStart = t; nextBlink = t + 3.5 + Math.random() * 2.8; }
        if (t > nextSmile) { smileStart = t; nextSmile = t + 8 + Math.random() * 5; }
        const blinkPulse = Math.exp(-Math.pow((t - blinkStart - 0.13) / 0.11, 2));
        const smilePulse = Math.exp(-Math.pow((t - smileStart - 0.55) / 0.78, 2));
        const targetBlink = clamp(state.blink / 100 + (state.autoAnimate ? blinkPulse : 0));
        const targetSmile = clamp(state.smile / 100 + (state.autoAnimate ? smilePulse * 0.42 : 0));
        currentBlink += (targetBlink - currentBlink) * 0.24;
        currentSmile += (targetSmile - currentSmile) * 0.16;
        mesh.morphTargetInfluences[blinkIndex] = currentBlink;
        mesh.morphTargetInfluences[smileIndex] = currentSmile;

        // Turn the complete head volume, not a floating facial sheet.
        const targetYaw = state.turn * 0.48 + (state.autoAnimate ? Math.sin(t * 0.36) * 0.28 : 0);
        currentYaw += (targetYaw - currentYaw) * 0.075;
        faceGroup.rotation.y = currentYaw;
        faceGroup.rotation.x = state.autoAnimate ? Math.sin(t * 0.22) * 0.025 : 0;
        controls.update();
        renderer.render(scene, camera);
      };
      animate();
    };
    image.onerror = () => { if (!disposed) host.dataset.error = 'Could not load portrait'; };
    image.src = photo.url;

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      controls.dispose();
      resources.forEach(resource => resource.dispose());
      scene.traverse(object => {
        if (object.isMesh) {
          object.geometry?.dispose();
          if (Array.isArray(object.material)) object.material.forEach(m => m.dispose());
          else object.material?.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, [photo.url, landmarks, background]);

  return <div className="three-mount" ref={mountRef} aria-label="Interactive estimated 2.5D head with textured facial surface and expression animation."/>;
}
