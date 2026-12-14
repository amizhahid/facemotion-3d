import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import Delaunator from 'delaunator';

function makeGeometry(landmarks) {
  const points = landmarks.map(p => [p.x, p.y]);
  const triangles = Delaunator.from(points).triangles;
  const positions = [], uvs = [];
  for (const p of landmarks) {
    const x = (p.x - 0.5) * 2.05;
    const y = (0.5 - p.y) * 2.05;
    const centerDepth = Math.max(0, 1 - (x*x/1.15 + y*y/1.55));
    const z = -p.z * 1.5 + centerDepth * 0.16;
    positions.push(x, y, z);
    uvs.push(p.x, 1 - p.y);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(Array.from(triangles));
  geometry.computeVertexNormals();
  return geometry;
}

export default function FaceStudio({ photo, landmarks, smile, blink }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ smile, blink });
  useEffect(() => { stateRef.current = { smile, blink }; }, [smile, blink]);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return undefined;
    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111520');
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 5.4);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const ambient = new THREE.HemisphereLight(0xffffff, 0x34364b, 2.1); scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-2, 3, 5); scene.add(key);
    const fill = new THREE.PointLight(0x6d83ff, 1.5, 10); fill.position.set(2, -1, 3); scene.add(fill);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.06;
    controls.enablePan = false; controls.minDistance = 3.2; controls.maxDistance = 7;
    controls.minPolarAngle = Math.PI * 0.28; controls.maxPolarAngle = Math.PI * 0.72;
    controls.target.set(0, 0, 0);

    const geometry = makeGeometry(landmarks);
    const texture = new THREE.TextureLoader().load(photo.url, () => { if (!disposed) texture.needsUpdate = true; });
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = -0.02;
    scene.add(mesh);

    const base = geometry.attributes.position.array.slice();
    const positions = geometry.attributes.position;
    const coords = landmarks;
    const smileWeights = coords.map(p => {
      const mouth = Math.exp(-Math.pow((p.y - 0.68) / 0.105, 2));
      const corners = Math.min(1, Math.abs(p.x - 0.5) / 0.22);
      return mouth * (0.25 + corners * 0.75);
    });
    const eyeWeights = coords.map(p => Math.max(Math.exp(-Math.pow((p.y - 0.405) / 0.045, 2)) * Math.exp(-Math.pow((p.x - 0.5) / 0.22, 4)), 0));

    const resize = () => {
      const w = host.clientWidth || 640, h = host.clientHeight || 500;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize); observer.observe(host); resize();
    let frame;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const s = stateRef.current.smile / 100;
      const b = stateRef.current.blink / 100;
      for (let i = 0; i < coords.length; i++) {
        const x = base[i*3], y = base[i*3+1];
        const w = smileWeights[i];
        positions.array[i*3] = x + Math.sign(coords[i].x - 0.5) * w * s * 0.035;
        positions.array[i*3+1] = base[i*3+1] + w * s * (Math.abs(coords[i].x - 0.5) > 0.12 ? 0.045 : -0.008);
        positions.array[i*3+1] -= eyeWeights[i] * b * (y > 0 ? 0.035 : -0.035);
      }
      positions.needsUpdate = true; geometry.computeVertexNormals();
      controls.update(); renderer.render(scene, camera);
    };
    animate();
    return () => {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      geometry.dispose(); material.dispose(); texture.dispose(); renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, [photo.url, landmarks]);

  return <div className="three-mount" ref={mountRef} aria-label="Interactive 3D facial mesh. Drag to rotate and scroll to zoom."/>;
}
