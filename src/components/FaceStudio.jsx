import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import Delaunator from 'delaunator';

const OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];

function makeGeometry(landmarks, width, height) {
  const points = landmarks.map(p => [p.x, p.y]);
  const triangles = Delaunator.from(points).triangles;
  const positions = [], uvs = [];
  for (const p of landmarks) {
    const x = (p.x - 0.5) * width;
    const y = (0.5 - p.y) * height;
    const depth = Math.max(0, 1 - ((p.x - 0.5) ** 2 / 0.12 + (p.y - 0.5) ** 2 / 0.2));
    positions.push(x, y, -p.z * width * 1.4 + depth * 0.055);
    uvs.push(p.x, 1 - p.y);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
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
    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111520');
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 5.2);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const ambient = new THREE.HemisphereLight(0xffffff, 0x34364b, 1.8); scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-2, 3, 5); scene.add(key);
    const fill = new THREE.PointLight(0x6d83ff, 0.7, 10); fill.position.set(2, -1, 3); scene.add(fill);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.06;
    controls.enablePan = false; controls.minDistance = 2.2; controls.maxDistance = 8;
    controls.target.set(0, 0, 0);

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const height = 2.8;
      const width = height * aspect;
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      // Keep the full portrait visible, but cut a clean opening for the animated face layer.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      OVAL.forEach((index, i) => {
        const p = landmarks[index];
        if (!p) return;
        const x = p.x * canvas.width, y = p.y * canvas.height;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.closePath(); ctx.fill();
      ctx.restore();
      const photoTexture = new THREE.CanvasTexture(canvas);
      photoTexture.colorSpace = THREE.SRGBColorSpace;
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: photoTexture, transparent: true, side: THREE.DoubleSide })
      );
      plane.position.z = 0;
      scene.add(plane);

      const faceTexture = new THREE.TextureLoader().load(photo.url);
      faceTexture.colorSpace = THREE.SRGBColorSpace;
      const geometry = makeGeometry(landmarks, width, height);
      const material = new THREE.MeshStandardMaterial({ map: faceTexture, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
      const faceGroup = new THREE.Group();
      const center = new THREE.Vector3();
      const xs = landmarks.map(p => p.x), ys = landmarks.map(p => p.y);
      center.set(((Math.min(...xs) + Math.max(...xs)) / 2 - 0.5) * width,
        (0.5 - (Math.min(...ys) + Math.max(...ys)) / 2) * height, 0.035);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.x = -center.x; mesh.position.y = -center.y;
      faceGroup.position.copy(center);
      faceGroup.add(mesh); scene.add(faceGroup);

      const base = geometry.attributes.position.array.slice();
      const positions = geometry.attributes.position;
      const smileWeights = landmarks.map(p => Math.exp(-Math.pow((p.y - 0.68) / 0.105, 2)) * (0.25 + Math.min(1, Math.abs(p.x - 0.5) / 0.22) * 0.75));
      const eyeWeights = landmarks.map(p => Math.exp(-Math.pow((p.y - 0.405) / 0.045, 2)) * Math.exp(-Math.pow((p.x - 0.5) / 0.22, 4)));

      const resize = () => {
        const w = host.clientWidth || 640, h = host.clientHeight || 500;
        renderer.setSize(w, h, false); camera.aspect = w / h;
        const vFov = THREE.MathUtils.degToRad(camera.fov);
        const fitHeight = height / (2 * Math.tan(vFov / 2));
        const fitWidth = width / (2 * Math.tan(vFov / 2) * camera.aspect);
        camera.position.z = Math.max(fitHeight, fitWidth) * 1.12;
        camera.updateProjectionMatrix();
      };
      const observer = new ResizeObserver(resize); observer.observe(host); resize();
      const clock = new THREE.Clock();
      let frame;
      const animate = () => {
        frame = requestAnimationFrame(animate);
        const t = clock.getElapsedTime();
        const s = Math.max(0, Math.min(100, stateRef.current.smile + (stateRef.current.autoAnimate ? (Math.sin(t * 1.15) > 0.45 ? 72 : 0) : 0))) / 100;
        const b = Math.max(0, Math.min(100, stateRef.current.blink + (stateRef.current.autoAnimate && Math.sin(t * 2.1) > 0.96 ? 100 : 0))) / 100;
        faceGroup.rotation.y = stateRef.current.turn * 0.42 + (stateRef.current.autoAnimate ? Math.sin(t * 0.72) * 0.28 : 0);
        for (let i = 0; i < landmarks.length; i++) {
          const x = base[i*3], y = base[i*3+1], w = smileWeights[i];
          positions.array[i*3] = x + Math.sign(landmarks[i].x - 0.5) * w * s * 0.035;
          positions.array[i*3+1] = y + w * s * (Math.abs(landmarks[i].x - 0.5) > 0.12 ? 0.045 : -0.008);
          positions.array[i*3+1] -= eyeWeights[i] * b * 0.035;
        }
        positions.needsUpdate = true; geometry.computeVertexNormals();
        controls.update(); renderer.render(scene, camera);
      };
      animate();
      host._cleanupScene = () => {
        cancelAnimationFrame(frame); observer.disconnect(); geometry.dispose(); material.dispose();
        faceTexture.dispose(); plane.geometry.dispose(); plane.material.dispose(); photoTexture.dispose();
      };
    };
    image.src = photo.url;
    const onResize = () => {};
    return () => {
      disposed = true; controls.dispose(); renderer.dispose();
      host._cleanupScene?.();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, [photo.url, landmarks]);

  return <div className="three-mount" ref={mountRef} aria-label="Full uploaded portrait with an animated 3D face. Drag to rotate and zoom."/>;
}
