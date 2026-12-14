import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FACEMESH_TESSELATION } from '../face-mesh-triangulation.js';

const EYES = [
  { corners: [33, 133], upper: [159, 158, 157, 160], lower: [145, 153, 154, 144] },
  { corners: [362, 263], upper: [386, 387, 385, 388], lower: [374, 380, 381, 373] }
];
const MOUTH_CORNERS = [61, 291];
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

function makeCleanPortraitTexture(image, landmarks) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  // So animated facial features do not appear twice, soften only the face
  // region in the backing portrait. The textured facial mesh sits above it.
  const blurred = document.createElement('canvas');
  blurred.width = canvas.width; blurred.height = canvas.height;
  const bctx = blurred.getContext('2d');
  bctx.filter = 'blur(18px)';
  bctx.drawImage(image, 0, 0);
  bctx.filter = 'none';
  ctx.save();
  ctx.beginPath();
  FACE_OVAL.forEach((id, index) => {
    const p = landmarks[id];
    const x = p.x * canvas.width, y = p.y * canvas.height;
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(blurred, 0, 0);
  ctx.restore();
  return new THREE.CanvasTexture(canvas);
}

function buildExpressionTargets(geometry, points, width, height) {
  const base = geometry.attributes.position.array;
  const eyes = EYES.map(eye => {
    const upper = eye.upper.map(i => points[i]);
    const lower = eye.lower.map(i => points[i]);
    const centerY = (upper.reduce((v, p) => v + p.y, 0) / upper.length +
      lower.reduce((v, p) => v + p.y, 0) / lower.length) / 2;
    const a = points[eye.corners[0]], b = points[eye.corners[1]];
    const radius = Math.max(0.028, dist(a, b) * 0.48);
    return {
      centerY,
      upper: gaussianWeights(points, eye.upper, radius),
      lower: gaussianWeights(points, eye.lower, radius)
    };
  });
  const mouth = gaussianWeights(points, MOUTH_RING, 0.072);
  const corners = MOUTH_CORNERS.map(id => gaussianWeights(points, [id], 0.070));
  const blink = new Float32Array(base.length);
  const smile = new Float32Array(base.length);
  for (let i = 0; i < points.length; i++) {
    const k = i * 3, p = points[i], x = base[k], y = base[k + 1], z = base[k + 2];
    let blinkY = 0;
    for (const eye of eyes) {
      const targetY = (0.5 - eye.centerY) * height;
      blinkY += (targetY - y) * (eye.upper[i] + eye.lower[i]) * 0.96;
    }
    blink[k] = x; blink[k + 1] = y + blinkY; blink[k + 2] = z;
    const left = corners[0][i], right = corners[1][i], mouthWeight = mouth[i];
    const lift = (left + right) * height * 0.052;
    const horizontal = (right - left) * width * 0.014;
    const inner = mouthWeight * height * (Math.abs(p.x - 0.5) < 0.035 ? -0.006 : 0.006);
    const cheek = Math.max(0, mouthWeight - Math.max(left, right)) * height * 0.010;
    smile[k] = x + horizontal;
    smile[k + 1] = y + lift + inner + cheek;
    smile[k + 2] = z + mouthWeight * 0.004;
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
    const dome = Math.max(0, 1 - nx * nx - ny * ny);
    const z = -p.z * width * 0.48 + dome * 0.055;
    const edge = Math.sqrt(nx * nx + ny * ny);
    const alpha = 0.025 + 0.975 * (1 - smooth(0.91, 1.08, edge));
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

export default function FaceStudio({ photo, landmarks, smile, blink, turn = 0, autoAnimate = false }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ smile, blink, turn, autoAnimate });
  useEffect(() => { stateRef.current = { smile, blink, turn, autoAnimate }; }, [smile, blink, turn, autoAnimate]);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return undefined;
    let disposed = false, frame = 0, observer;
    const resources = [];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111520');
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x34364b, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(-2, 3, 5); scene.add(key);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.07;
    controls.enablePan = false; controls.enableRotate = false; controls.enableZoom = true;
    controls.minDistance = 2; controls.maxDistance = 8;

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const height = 2.8, width = height * aspect;
      const portraitTexture = makeCleanPortraitTexture(image, landmarks);
      portraitTexture.colorSpace = THREE.SRGBColorSpace; resources.push(portraitTexture);
      const portraitGeometry = new THREE.PlaneGeometry(width, height);
      const portraitMaterial = new THREE.MeshBasicMaterial({ map: portraitTexture });
      resources.push(portraitGeometry, portraitMaterial);
      scene.add(new THREE.Mesh(portraitGeometry, portraitMaterial));

      const faceTexture = new THREE.TextureLoader().load(photo.url);
      faceTexture.colorSpace = THREE.SRGBColorSpace; resources.push(faceTexture);
      const points = landmarks.slice(0, 468);
      const geometry = makeGeometry(landmarks, width, height); resources.push(geometry);
      const material = new THREE.MeshBasicMaterial({
        map: faceTexture, vertexColors: true, vertexAlphas: true,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
      });
      resources.push(material);
      const faceGroup = new THREE.Group();
      const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
      const minY = Math.min(...points.map(p => p.y)), maxY = Math.max(...points.map(p => p.y));
      faceGroup.position.set(((minX + maxX) / 2 - 0.5) * width, (0.5 - (minY + maxY) / 2) * height, 0.022);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(-faceGroup.position.x, -faceGroup.position.y, 0);
      faceGroup.add(mesh); scene.add(faceGroup);

      buildExpressionTargets(geometry, points, width, height);
      mesh.updateMorphTargets();
      const blinkIndex = mesh.morphTargetDictionary.blink;
      const smileIndex = mesh.morphTargetDictionary.smile;

      const resize = () => {
        const w = host.clientWidth || 640, h = host.clientHeight || 500;
        renderer.setSize(w, h, false); camera.aspect = w / h;
        const fov = THREE.MathUtils.degToRad(camera.fov);
        camera.position.set(0, 0, Math.max(height / (2 * Math.tan(fov / 2)), width / (2 * Math.tan(fov / 2) * camera.aspect)) * 1.12);
        camera.updateProjectionMatrix();
      };
      observer = new ResizeObserver(resize); observer.observe(host); resize();

      const resize = () => {
        const w = host.clientWidth || 640, h = host.clientHeight || 500;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const fov = THREE.MathUtils.degToRad(camera.fov);
        camera.position.set(0, 0, Math.max(
          height / (2 * Math.tan(fov / 2)),
          width / (2 * Math.tan(fov / 2) * camera.aspect)
        ) * 1.12);
        camera.updateProjectionMatrix();
      };
      observer = new ResizeObserver(resize);
      observer.observe(host);
      resize();

      const clock = new THREE.Clock();
      let nextBlink = 2.4, blinkStart = -10, nextSmile = 6, smileStart = -10;
      const animate = () => {
        if (disposed) return;
        frame = requestAnimationFrame(animate);
        const t = clock.getElapsedTime(), state = stateRef.current;
        if (t > nextBlink) { blinkStart = t; nextBlink = t + 3.8 + Math.random() * 2.6; }
        if (t > nextSmile) { smileStart = t; nextSmile = t + 8 + Math.random() * 5; }
        const blinkPulse = Math.exp(-Math.pow((t - blinkStart - 0.12) / 0.105, 2));
        const smilePulse = Math.exp(-Math.pow((t - smileStart - 0.55) / 0.8, 2));
        const blinkAmount = clamp(state.blink / 100 + (state.autoAnimate ? blinkPulse : 0));
        const smileAmount = clamp(state.smile / 100 + (state.autoAnimate ? smilePulse * 0.48 : 0));
        // Morph targets are full facial shapes, blended by the renderer rather
        // than repeatedly accumulating per-frame vertex edits.
        mesh.morphTargetInfluences[blinkIndex] = blinkAmount;
        mesh.morphTargetInfluences[smileIndex] = smileAmount;
        const yaw = state.turn * 0.30 + (state.autoAnimate ? Math.sin(t * 0.34) * 0.10 : 0);
        faceGroup.rotation.y += (yaw - faceGroup.rotation.y) * 0.12;
        controls.update(); renderer.render(scene, camera);
      };
      animate();
    };
    image.onerror = () => { if (!disposed) host.dataset.error = 'Could not load portrait'; };
    image.src = photo.url;

    return () => {
      disposed = true; cancelAnimationFrame(frame); observer?.disconnect(); controls.dispose();
      resources.forEach(resource => resource.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, [photo.url, landmarks]);

  return <div className="three-mount" ref={mountRef} aria-label="Interactive portrait with a softly blended facial mesh and subtle expression animation."/>;
}
