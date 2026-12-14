import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import Delaunator from 'delaunator';

const EYES = [33, 133, 159, 145, 160, 144, 158, 153, 154, 155, 263, 362, 386, 374, 387, 373, 385, 380, 381, 382];
const MOUTH = [61, 291, 13, 14, 78, 308, 82, 312, 87, 317];

function clamp(v, lo = 0, hi = 1) { return Math.max(lo, Math.min(hi, v)); }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }

function makeGeometry(landmarks, width, height) {
  const triangles = Delaunator.from(landmarks.map(p => [p.x, p.y])).triangles;
  const positions = [], uvs = [], colors = [];
  for (const p of landmarks) {
    const x = (p.x - 0.5) * width;
    const y = (0.5 - p.y) * height;
    // A shallow depth profile keeps the photo registered instead of making a detached rotating mask.
    const nx = (p.x - 0.5) / 0.235, ny = (p.y - 0.49) / 0.31;
    const r = Math.sqrt(nx * nx + ny * ny);
    const z = 0.045 * Math.max(0, 1 - r * r) - p.z * width * 0.42;
    const alpha = smoothstep(1.04, 0.78, r);
    positions.push(x, y, z);
    uvs.push(p.x, 1 - p.y);
    colors.push(1, 1, 1, alpha);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(Array.from(triangles));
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const ambient = new THREE.HemisphereLight(0xffffff, 0x34364b, 1.8); scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 1.25); key.position.set(-2, 3, 5); scene.add(key);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.07;
    controls.enablePan = false; controls.enableRotate = false; controls.enableZoom = true;
    controls.minDistance = 2; controls.maxDistance = 8;
    controls.minPolarAngle = Math.PI * 0.35; controls.maxPolarAngle = Math.PI * 0.65;
    controls.target.set(0, 0, 0);

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const height = 2.8, width = height * aspect;
      const portraitTexture = new THREE.TextureLoader().load(photo.url);
      resources.push(portraitTexture);
      portraitTexture.colorSpace = THREE.SRGBColorSpace;
      const portrait = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: portraitTexture })
      );
      resources.push(portrait.geometry, portrait.material);
      scene.add(portrait);

      const faceTexture = new THREE.TextureLoader().load(photo.url);
      resources.push(faceTexture);
      faceTexture.colorSpace = THREE.SRGBColorSpace;
      const geometry = makeGeometry(landmarks, width, height);
      resources.push(geometry);
      const material = new THREE.MeshBasicMaterial({
        map: faceTexture, vertexColors: true, transparent: true,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false
      });
      resources.push(material);
      const faceMesh = new THREE.Mesh(geometry, material);
      faceMesh.position.z = 0.012;
      scene.add(faceMesh);

      const base = geometry.attributes.position.array.slice();
      const positions = geometry.attributes.position;
      const eyeSet = new Set(EYES), mouthSet = new Set(MOUTH.filter(Number.isInteger));
      const eyeWeights = landmarks.map((p, i) => {
        const d = Math.min(...EYES.map(j => {
          const q = landmarks[j]; return Math.hypot((p.x - q.x) * 1.4, p.y - q.y);
        }));
        return eyeSet.has(i) ? 1 : Math.exp(-Math.pow(d / 0.035, 2));
      });
      const mouthWeights = landmarks.map((p, i) => {
        const d = Math.min(...[61,291,13,14,78,308,82,312,87,317].map(j => {
          const q = landmarks[j]; return Math.hypot((p.x - q.x) * 1.4, p.y - q.y);
        }));
        return mouthSet.has(i) ? 1 : Math.exp(-Math.pow(d / 0.045, 2));
      });
      const resize = () => {
        const w = host.clientWidth || 640, h = host.clientHeight || 500;
        renderer.setSize(w, h, false); camera.aspect = w / h;
        const fov = THREE.MathUtils.degToRad(camera.fov);
        camera.position.set(0, 0, Math.max(height / (2 * Math.tan(fov / 2)), width / (2 * Math.tan(fov / 2) * camera.aspect)) * 1.12);
        camera.updateProjectionMatrix();
      };
      observer = new ResizeObserver(resize); observer.observe(host); resize();

      const clock = new THREE.Clock();
      let nextBlink = 3.2, blinkStart = -10, nextSmile = 5.5, smileStart = -10;
      const animate = () => {
        if (disposed) return;
        frame = requestAnimationFrame(animate);
        const t = clock.getElapsedTime(), state = stateRef.current;
        if (t > nextBlink) { blinkStart = t; nextBlink = t + 3.5 + Math.random() * 2.8; }
        if (t > nextSmile) { smileStart = t; nextSmile = t + 7 + Math.random() * 5; }
        const blinkPulse = Math.exp(-Math.pow((t - blinkStart - 0.11) / 0.10, 2));
        const smilePulse = Math.exp(-Math.pow((t - smileStart - 0.65) / 0.75, 2));
        const s = clamp(state.smile / 100 + (state.autoAnimate ? smilePulse * 0.42 : 0));
        const b = clamp(state.blink / 100 + (state.autoAnimate ? blinkPulse : 0));
        // Keep yaw deliberately restrained: large turns cannot be reconstructed from a single frontal photo.
        const yaw = state.turn * 0.13 + (state.autoAnimate ? Math.sin(t * 0.38) * 0.075 : 0);
        for (let i = 0; i < landmarks.length; i++) {
          const x = base[i * 3], y = base[i * 3 + 1], p = landmarks[i];
          const mouth = mouthWeights[i], eye = eyeWeights[i];
          const side = Math.sign(p.x - 0.5);
          positions.array[i * 3] = x + side * mouth * s * 0.018 + (base[i * 3 + 2] * Math.sin(yaw) * 0.18);
          positions.array[i * 3 + 1] = y + mouth * s * (Math.abs(p.x - 0.5) > 0.045 ? 0.025 : -0.008);
          // Approximate lid closure by drawing upper/lower lid landmarks toward each other.
          const eyeCenterY = p.y < 0.43 ? 0.405 : 0.405;
          positions.array[i * 3 + 1] -= eye * b * (p.y < eyeCenterY ? 0.012 : -0.012);
          positions.array[i * 3 + 2] = base[i * 3 + 2] + Math.abs(side) * yaw * 0.025;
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

  return <div className="three-mount" ref={mountRef} aria-label="Full portrait with a softly blended animated facial surface."/>;
}
