import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FACEMESH_TESSELATION } from '../face-mesh-triangulation.js';

const UPPER_EYES = [159, 158, 157, 160, 387, 386, 385, 388];
const LOWER_EYES = [145, 153, 154, 144, 374, 380, 381, 373];
const LEFT_EYE = [33, 133, 159, 145, 160, 144, 158, 153, 154, 155];
const RIGHT_EYE = [362, 263, 386, 374, 387, 373, 385, 380, 381, 382];
const MOUTH_CORNERS = [61, 291];
const MOUTH_RING = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78];

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const distance = (a, b) => Math.hypot((a.x - b.x) * 1.25, a.y - b.y);

function makeGeometry(landmarks, width, height) {
  const points = landmarks.slice(0, 468);
  const positions = [], uvs = [], colors = [];
  const faceCenter = { x: 0.5, y: 0.49 };
  for (const p of points) {
    const x = (p.x - 0.5) * width;
    const y = (0.5 - p.y) * height;
    const nx = (p.x - faceCenter.x) / 0.245;
    const ny = (p.y - faceCenter.y) / 0.32;
    const dome = Math.max(0, 1 - nx * nx - ny * ny);
    const z = -p.z * width * 0.48 + dome * 0.055;
    const edge = Math.sqrt(nx * nx + ny * ny);
    const alpha = 0.12 + 0.88 * (1 - smooth(0.88, 1.08, edge));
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

function buildWeights(points, ids, radius) {
  const anchors = ids.map(i => points[i]).filter(Boolean);
  return points.slice(0, 468).map(p => {
    const d = Math.min(...anchors.map(q => distance(p, q)));
    return Math.exp(-Math.pow(d / radius, 2));
  });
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

    const ambient = new THREE.HemisphereLight(0xffffff, 0x34364b, 1.5); scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(-2, 3, 5); scene.add(key);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.07;
    controls.enablePan = false; controls.enableRotate = false; controls.enableZoom = true;
    controls.minDistance = 2; controls.maxDistance = 8;

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const height = 2.8, width = height * aspect;
      const portraitTexture = new THREE.TextureLoader().load(photo.url);
      portraitTexture.colorSpace = THREE.SRGBColorSpace;
      resources.push(portraitTexture);
      const portraitGeometry = new THREE.PlaneGeometry(width, height);
      const portraitMaterial = new THREE.MeshBasicMaterial({ map: portraitTexture });
      resources.push(portraitGeometry, portraitMaterial);
      scene.add(new THREE.Mesh(portraitGeometry, portraitMaterial));

      const faceTexture = new THREE.TextureLoader().load(photo.url);
      faceTexture.colorSpace = THREE.SRGBColorSpace;
      resources.push(faceTexture);
      const points = landmarks.slice(0, 468);
      const geometry = makeGeometry(landmarks, width, height);
      resources.push(geometry);
      const material = new THREE.MeshBasicMaterial({
        map: faceTexture, vertexColors: true, vertexAlphas: true,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        toneMapped: false
      });
      resources.push(material);
      const faceGroup = new THREE.Group();
      const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
      const minY = Math.min(...points.map(p => p.y)), maxY = Math.max(...points.map(p => p.y));
      faceGroup.position.set(((minX + maxX) / 2 - 0.5) * width, (0.5 - (minY + maxY) / 2) * height, 0.022);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(-faceGroup.position.x, -faceGroup.position.y, 0);
      faceGroup.add(mesh); scene.add(faceGroup);

      const base = geometry.attributes.position.array.slice();
      const positions = geometry.attributes.position;
      const upperEyeWeights = buildWeights(points, UPPER_EYES, 0.045);
      const lowerEyeWeights = buildWeights(points, LOWER_EYES, 0.045);
      const leftEyeWeights = buildWeights(points, LEFT_EYE, 0.052);
      const rightEyeWeights = buildWeights(points, RIGHT_EYE, 0.052);
      const mouthWeights = buildWeights(points, MOUTH_RING, 0.060);
      const leftCorner = points[MOUTH_CORNERS[0]], rightCorner = points[MOUTH_CORNERS[1]];
      const leftCornerWeights = buildWeights(points, [MOUTH_CORNERS[0]], 0.065);
      const rightCornerWeights = buildWeights(points, [MOUTH_CORNERS[1]], 0.065);

      const resize = () => {
        const w = host.clientWidth || 640, h = host.clientHeight || 500;
        renderer.setSize(w, h, false); camera.aspect = w / h;
        const fov = THREE.MathUtils.degToRad(camera.fov);
        camera.position.set(0, 0, Math.max(height / (2 * Math.tan(fov / 2)), width / (2 * Math.tan(fov / 2) * camera.aspect)) * 1.12);
        camera.updateProjectionMatrix();
      };
      observer = new ResizeObserver(resize); observer.observe(host); resize();

      const clock = new THREE.Clock();
      let nextBlink = 2.4, blinkStart = -10, nextSmile = 6.0, smileStart = -10;
      const animate = () => {
        if (disposed) return;
        frame = requestAnimationFrame(animate);
        const t = clock.getElapsedTime(), state = stateRef.current;
        if (t > nextBlink) { blinkStart = t; nextBlink = t + 3.8 + Math.random() * 2.6; }
        if (t > nextSmile) { smileStart = t; nextSmile = t + 8 + Math.random() * 5; }
        const blinkPulse = Math.exp(-Math.pow((t - blinkStart - 0.12) / 0.105, 2));
        const smilePulse = Math.exp(-Math.pow((t - smileStart - 0.55) / 0.8, 2));
        const b = clamp(state.blink / 100 + (state.autoAnimate ? blinkPulse : 0));
        const s = clamp(state.smile / 100 + (state.autoAnimate ? smilePulse * 0.48 : 0));
        const yaw = state.turn * 0.10 + (state.autoAnimate ? Math.sin(t * 0.34) * 0.055 : 0);
        faceGroup.rotation.y = yaw;
        for (let i = 0; i < points.length; i++) {
          const p = points[i], x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
          const upper = upperEyeWeights[i], lower = lowerEyeWeights[i];
          const eyeSide = Math.max(leftEyeWeights[i], rightEyeWeights[i]);
          const mouth = mouthWeights[i];
          const left = leftCornerWeights[i], right = rightCornerWeights[i];
          // Upper and lower eyelid contours move toward one another to close the eye.
          positions.array[i * 3 + 1] = y - upper * b * 0.018 + lower * b * 0.016;
          // Smile lifts both mouth corners with a smaller cheek response.
          positions.array[i * 3] = x + (right - left) * s * 0.006;
          positions.array[i * 3 + 1] += (left + right) * s * 0.030 + mouth * s * (Math.abs(p.x - 0.5) < 0.035 ? -0.004 : 0.003);
          // Tiny depth modulation avoids a completely paper-flat expression.
          positions.array[i * 3 + 2] = z + eyeSide * b * 0.002 + mouth * s * 0.003;
        }
        positions.needsUpdate = true;
        geometry.computeVertexNormals();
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

  return <div className="three-mount" ref={mountRef} aria-label="Full portrait with a canonical, softly blended facial mesh and expression animation."/>;
}
