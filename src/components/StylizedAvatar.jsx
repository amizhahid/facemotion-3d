import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (current, target, amount) => current + (target - current) * amount;

function makeMesh(geometry, material, position, parent, scale) {
  const mesh = new THREE.Mesh(geometry, material);
  if (position) mesh.position.set(...position);
  if (scale) mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

export default function StylizedAvatar({ smile = 0, blink = 0, turn = 0, autoAnimate = false, resetToken = 0 }) {
  const hostRef = useRef(null);
  const [error, setError] = useState('');
  const controlsRef = useRef({ smile, blink, turn, autoAnimate, resetToken });
  useEffect(() => { controlsRef.current = { smile, blink, turn, autoAnimate, resetToken }; }, [smile, blink, turn, autoAnimate, resetToken]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let raf = 0;
    let observer;
    let renderer;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#151a2a');
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0.1, 8.2);

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor('#151a2a', 1);
      host.appendChild(renderer.domElement);
    } catch {
      setError('WebGL is unavailable in this browser.');
      return undefined;
    }

    scene.add(new THREE.HemisphereLight(0xdce7ff, 0x3c3040, 2.1));
    const key = new THREE.DirectionalLight(0xffe1c9, 2.3);
    key.position.set(-3, 5, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9baeff, 1.1);
    fill.position.set(4, 1, 3);
    scene.add(fill);

    const skin = new THREE.MeshStandardMaterial({ color: '#bd826d', roughness: 0.78 });
    const skinLight = new THREE.MeshStandardMaterial({ color: '#d49a82', roughness: 0.72 });
    const hair = new THREE.MeshStandardMaterial({ color: '#241b20', roughness: 0.88 });
    const eyeWhite = new THREE.MeshStandardMaterial({ color: '#f4eee7', roughness: 0.35 });
    const iris = new THREE.MeshStandardMaterial({ color: '#4c756f', roughness: 0.28 });
    const pupil = new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.2 });
    const mouthMat = new THREE.MeshStandardMaterial({ color: '#713b43', roughness: 0.55 });
    const shirt = new THREE.MeshStandardMaterial({ color: '#53658e', roughness: 0.9 });

    // The torso and neck are deliberately outside the head pivot.
    makeMesh(new THREE.CapsuleGeometry(0.72, 0.62, 4, 12), shirt, [0, -2.02, 0], scene, [1.38, 0.82, 0.7]);
    makeMesh(new THREE.CylinderGeometry(0.29, 0.34, 0.82, 20), skin, [0, -1.18, 0], scene);

    const pivot = new THREE.Group();
    pivot.position.set(0, -0.45, 0);
    scene.add(pivot);

    makeMesh(new THREE.SphereGeometry(1, 32, 24), skin, [0, 0.38, 0], pivot, [0.78, 1.02, 0.68]);
    // Ears, nose, and cheek volumes create a readable stylized silhouette.
    for (const side of [-1, 1]) {
      makeMesh(new THREE.SphereGeometry(0.23, 16, 12), skin, [side * 0.77, 0.36, 0], pivot, [0.55, 1, 0.48]);
      makeMesh(new THREE.SphereGeometry(0.22, 16, 12), skinLight, [side * 0.43, -0.08, 0.48], pivot, [1, 0.62, 0.28]);
    }
    makeMesh(new THREE.SphereGeometry(0.16, 16, 12), skinLight, [0, 0.12, 0.63], pivot, [0.72, 0.78, 0.8]);

    // Hair cap plus swept fringe. These are simple procedural meshes, no external assets.
    makeMesh(new THREE.SphereGeometry(0.82, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), hair, [0, 0.72, -0.02], pivot, [1.02, 0.94, 0.9]);
    makeMesh(new THREE.SphereGeometry(0.58, 20, 12), hair, [-0.34, 0.93, 0.43], pivot, [0.95, 0.28, 0.45]);

    const eyes = [];
    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.31, 0.43, 0.565);
      pivot.add(eyeGroup);
      makeMesh(new THREE.SphereGeometry(0.17, 20, 14), eyeWhite, [0, 0, 0], eyeGroup, [1.22, 0.66, 0.36]);
      makeMesh(new THREE.SphereGeometry(0.075, 16, 12), iris, [0, 0, 0.052], eyeGroup, [1, 1, 0.42]);
      makeMesh(new THREE.SphereGeometry(0.036, 12, 10), pupil, [0, 0, 0.078], eyeGroup, [1, 1, 0.45]);
      const lid = makeMesh(new THREE.SphereGeometry(0.18, 20, 14), skinLight, [0, 0.02, 0.11], eyeGroup, [1.25, 0.02, 0.4]);
      eyes.push({ lid, group: eyeGroup, side });
    }

    const mouth = new THREE.Group();
    mouth.position.set(0, -0.22, 0.625);
    pivot.add(mouth);
    const mouthShape = new THREE.Shape();
    mouthShape.moveTo(-0.25, 0);
    mouthShape.quadraticCurveTo(0, -0.11, 0.25, 0);
    mouthShape.quadraticCurveTo(0, 0.035, -0.25, 0);
    const mouthMesh = new THREE.Mesh(new THREE.ShapeGeometry(mouthShape, 16), mouthMat);
    mouth.add(mouthMesh);
    const smileLine = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.25, 0, 0.01), new THREE.Vector3(0, -0.09, 0.01), new THREE.Vector3(0.25, 0, 0.01)), 20, 0.012, 6, false), mouthMat);
    mouth.add(smileLine);

    const cheekL = pivot.children.find(o => o.position.x < -0.4 && o.position.y < 0);
    const cheekR = pivot.children.find(o => o.position.x > 0.4 && o.position.y < 0);
    const resize = () => {
      const w = host.clientWidth || 480;
      const h = host.clientHeight || 480;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = w < 520 ? 9.1 : 8.2;
      camera.updateProjectionMatrix();
    };
    observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let yaw = 0;
    let targetYaw = clamp(turn, -1, 1) * 0.48;
    let drag = null;
    let currentSmile = 0;
    let currentBlink = 0;
    let lastReset = resetToken;
    let lastTurn = turn;
    let wasAuto = autoAnimate;
    const onDown = event => {
      if (drag || controlsRef.current.autoAnimate || (event.pointerType === 'mouse' && event.button !== 0)) return;
      drag = { id: event.pointerId, x: event.clientX, yaw: targetYaw };
      try { renderer.domElement.setPointerCapture?.(event.pointerId); } catch { /* Synthetic pointer events may not have active capture. */ }
    };
    const onMove = event => {
      if (!drag || drag.id !== event.pointerId) return;
      targetYaw = clamp(drag.yaw + (event.clientX - drag.x) * 0.009, -0.62, 0.62);
    };
    const onUp = event => {
      if (drag?.id === event.pointerId) drag = null;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);
    renderer.domElement.addEventListener('lostpointercapture', onUp);

    const clock = new THREE.Clock();
    const render = () => {
      if (disposed) return;
      raf = requestAnimationFrame(render);
      const t = clock.getElapsedTime();
      const state = controlsRef.current;
      const explicitCommand = state.resetToken !== lastReset || state.turn !== lastTurn;
      if (explicitCommand || (wasAuto && !state.autoAnimate)) {
        lastReset = state.resetToken;
        lastTurn = state.turn;
        drag = null;
        targetYaw = clamp(state.turn, -1, 1) * 0.48;
      }
      if (state.autoAnimate) {
        targetYaw = Math.sin(t * 0.72) * 0.22;
      }
      wasAuto = state.autoAnimate;
      yaw = ease(yaw, targetYaw, 0.13);
      pivot.rotation.y = yaw;
      pivot.rotation.z = Math.sin(yaw) * -0.035;
      currentSmile = ease(currentSmile, clamp(state.smile / 100, 0, 1), 0.18);
      currentBlink = ease(currentBlink, clamp(state.blink / 100, 0, 1), 0.24);
      const idleBlink = state.autoAnimate ? Math.pow(Math.max(0, Math.cos(t * 1.8)), 32) * 0.92 : 0;
      const lidClose = Math.max(currentBlink, idleBlink);
      for (const eye of eyes) {
        eye.group.scale.y = 1 - currentSmile * 0.12;
        eye.lid.scale.y = 0.02 + lidClose * 0.205;
        eye.lid.position.y = 0.075 - lidClose * 0.055;
      }
      // Exaggerated cartoon smile: widen the mouth and lift its corners.
      mouth.scale.x = 0.86 + currentSmile * 0.32;
      mouth.scale.y = 0.35 + currentSmile * 1.65;
      mouth.position.y = -0.22 + currentSmile * 0.035;
      if (cheekL) { cheekL.scale.y = 0.62 + currentSmile * 0.12; cheekL.position.y = -0.08 + currentSmile * 0.025; }
      if (cheekR) { cheekR.scale.y = 0.62 + currentSmile * 0.12; cheekR.position.y = -0.08 + currentSmile * 0.025; }
      renderer.render(scene, camera);
      host.dataset.rendered = 'true';
    };
    render();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.domElement.removeEventListener('lostpointercapture', onUp);
      delete host.dataset.rendered;
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      scene.traverse(object => {
        if (object.geometry) object.geometry.dispose();
      });
      [skin, skinLight, hair, eyeWhite, iris, pupil, mouthMat, shirt].forEach(material => material.dispose());
    };
  }, []);

  return <div ref={hostRef} className="three-mount stylized-avatar" data-testid="stylized-avatar" aria-label="Stylized articulated 3D avatar. Drag to rotate the head; torso and background remain fixed.">
    {error && <div className="renderer-error" role="alert" data-testid="renderer-error">{error}</div>}
    <div className="head-mode-caption">STYLIZED 3D AVATAR · SYNTHETIC · BODY FIXED</div>
  </div>;
}
