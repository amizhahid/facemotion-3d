import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FACEMESH_TESSELATION } from '../face-mesh-triangulation.js';

// MediaPipe Face Mesh oval, clockwise around the visible facial boundary.
const FACE_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
const EYE_RINGS = [[33,160,158,133,153,144,145,163], [362,385,387,263,373,380,374,390]];
const MOUTH_RING = [61,146,91,181,84,17,314,405,321,375,291,308,324,318,402,317,14,87,178,88,95,78];

const clamp = (v, a=0, b=1) => Math.max(a, Math.min(b, v));
const smoothstep = (a,b,x) => { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); };

function createPortraitTextures(image, landmarks) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);

  // Remove only the interior face from the backing photograph. The original
  // photo remains intact everywhere else: hair, ears, neck, shoulders, clothes.
  // The textured landmark mesh fills this opening with the exact source pixels.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  FACE_OVAL.forEach((index, i) => {
    const p = landmarks[index];
    const x = p.x * canvas.width, y = p.y * canvas.height;
    if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const backing = new THREE.CanvasTexture(canvas);
  backing.colorSpace = THREE.SRGBColorSpace;
  backing.generateMipmaps = true;
  backing.minFilter = THREE.LinearMipmapLinearFilter;
  backing.magFilter = THREE.LinearFilter;

  const face = new THREE.Texture(image);
  face.colorSpace = THREE.SRGBColorSpace;
  face.generateMipmaps = true;
  face.minFilter = THREE.LinearMipmapLinearFilter;
  face.magFilter = THREE.LinearFilter;
  face.needsUpdate = true;
  return { backing, face };
}

function buildFaceGeometry(landmarks, width, height) {
  const points = landmarks.slice(0, 468);
  const zValues = points.map(p => p.z ?? 0).sort((a,b)=>a-b);
  const zNear = zValues[Math.floor(zValues.length * 0.05)];
  const zFar = zValues[Math.floor(zValues.length * 0.95)];
  const zRange = Math.max(1e-5, zFar - zNear);
  const positions = new Float32Array(points.length * 3);
  const uvs = new Float32Array(points.length * 2);

  points.forEach((p, i) => {
    // Use the source image's normalized coordinates without a second crop or
    // an assumed portrait aspect ratio. MediaPipe z is relative to image width.
    positions[i*3] = (p.x - 0.5) * width;
    positions[i*3+1] = (0.5 - p.y) * height;
    const normalizedDepth = clamp(((p.z ?? 0) - zNear) / zRange);
    positions[i*3+2] = (1 - normalizedDepth) * Math.min(width, height) * 0.075;
    uvs[i*2] = p.x;
    uvs[i*2+1] = 1 - p.y;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs,2));
  geometry.setIndex(FACEMESH_TESSELATION);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function makePortraitPlane(width,height,texture,z) {
  const geometry = new THREE.PlaneGeometry(width,height,1,1);
  const material = new THREE.MeshBasicMaterial({
    map:texture, transparent:true, depthWrite:false,
    side:THREE.DoubleSide, toneMapped:false
  });
  const plane = new THREE.Mesh(geometry,material);
  plane.position.z = z;
  return plane;
}

function makeFacialExpressionTargets(geometry, landmarks, width, height) {
  // Localized low-amplitude shape targets. These do not fabricate eyeballs or
  // replace eye pixels. They provide subtle motion only; natural closure from
  // one still photo remains an approximation without a fitted eyelid rig.
  const base = geometry.attributes.position.array;
  const makeTarget = (name, anchors, radius, dx, dy, dz=0) => {
    const target = new Float32Array(base.length);
    const anchorPoints = anchors.map(i=>landmarks[i]);
    for (let i=0;i<468;i++) {
      const p=landmarks[i];
      let weight=0;
      for(const q of anchorPoints) {
        const d=Math.hypot((p.x-q.x)*1.15,p.y-q.y);
        weight=Math.max(weight,Math.exp(-Math.pow(d/radius,2)));
      }
      target[i*3]=base[i*3]+dx*width*weight;
      target[i*3+1]=base[i*3+1]+dy*height*weight;
      target[i*3+2]=base[i*3+2]+dz*width*weight;
    }
    const attr=new THREE.Float32BufferAttribute(target,3);
    attr.name=name;
    return attr;
  };
  geometry.morphAttributes.position=[
    makeTarget('smile',[61,291,78,308],0.085,0,0.014,0.004),
    makeTarget('blink',EYE_RINGS.flat(),0.052,0,-0.002,0.002),
    makeTarget('browRaise',[70,63,105,300,293,334],0.07,0,0.008,0)
  ];
  geometry.morphTargetsRelative=false;
}

export default function FaceStudio({ photo, landmarks, smile=0, blink=0, turn=0, autoAnimate=false, background='white' }) {
  const mountRef=useRef(null);
  const stateRef=useRef({smile,blink,turn,autoAnimate});
  useEffect(()=>{stateRef.current={smile,blink,turn,autoAnimate};},[smile,blink,turn,autoAnimate]);

  useEffect(()=>{
    const host=mountRef.current;
    if(!host || !photo?.url || !landmarks?.length) return undefined;
    let disposed=false, raf=0, observer=null;
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(background==='white'?'#ffffff':'#b9d9f5');
    const camera=new THREE.PerspectiveCamera(32,1,0.01,100);
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.NoToneMapping;
    host.appendChild(renderer.domElement);

    const controls=new OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true;
    controls.dampingFactor=0.08;
    controls.enablePan=false;
    controls.enableRotate=false;
    controls.enableZoom=true;
    controls.minDistance=0.8;
    controls.maxDistance=8;

    const image=new Image();
    image.onload=()=>{
      if(disposed) return;
      const imageWidth=image.naturalWidth;
      const imageHeight=image.naturalHeight;
      const aspect=imageWidth/imageHeight;
      // Fit the entire uploaded photograph. This preserves hair, ears, neck,
      // shoulders and clothing instead of synthesizing replacement anatomy.
      const worldHeight=3.2;
      const worldWidth=worldHeight*aspect;
      const portraitGroup=new THREE.Group();
      scene.add(portraitGroup);

      const textures=createPortraitTextures(image,landmarks);
      const backing=makePortraitPlane(worldWidth,worldHeight,textures.backing,-0.018);
      portraitGroup.add(backing);

      const faceGeometry=buildFaceGeometry(landmarks,worldWidth,worldHeight);
      makeFacialExpressionTargets(faceGeometry,landmarks,worldWidth,worldHeight);
      const faceMaterial=new THREE.MeshBasicMaterial({
        map:textures.face, side:THREE.DoubleSide, toneMapped:false
      });
      const faceMesh=new THREE.Mesh(faceGeometry,faceMaterial);
      faceMesh.position.z=0.002;
      faceMesh.updateMorphTargets();
      portraitGroup.add(faceMesh);

      const resize=()=>{
        const w=host.clientWidth||640, h=host.clientHeight||480;
        renderer.setSize(w,h,false);
        camera.aspect=w/h;
        const vertical=worldHeight/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
        const horizontal=worldWidth/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)*camera.aspect));
        camera.position.set(0,0,Math.max(vertical,horizontal)*1.08);
        camera.lookAt(0,0,0);
        camera.updateProjectionMatrix();
      };
      observer=new ResizeObserver(resize);
      observer.observe(host);
      resize();

      const clock=new THREE.Clock();
      let yaw=0,pitch=0,smileNow=0,blinkNow=0,browNow=0;
      let nextBlink=2.3,blinkAt=-10,nextSmile=6,smileAt=-10;
      const smileIndex=faceMesh.morphTargetDictionary.smile;
      const blinkIndex=faceMesh.morphTargetDictionary.blink;
      const browIndex=faceMesh.morphTargetDictionary.browRaise;

      const render=()=>{
        if(disposed) return;
        raf=requestAnimationFrame(render);
        const t=clock.getElapsedTime();
        const s=stateRef.current;
        if(t>nextBlink){blinkAt=t;nextBlink=t+3.4+Math.random()*2.8;}
        if(t>nextSmile){smileAt=t;nextSmile=t+7+Math.random()*5;}
        const autoBlink=s.autoAnimate?Math.exp(-Math.pow((t-blinkAt-0.12)/0.105,2)):0;
        const autoSmile=s.autoAnimate?Math.exp(-Math.pow((t-smileAt-0.5)/0.75,2))*0.22:0;
        blinkNow+=(clamp(s.blink/100+autoBlink)-blinkNow)*0.22;
        smileNow+=(clamp(s.smile/100+autoSmile)-smileNow)*0.16;
        browNow+=(clamp(autoSmile*0.35)-browNow)*0.12;
        faceMesh.morphTargetInfluences[blinkIndex]=blinkNow;
        faceMesh.morphTargetInfluences[smileIndex]=smileNow;
        faceMesh.morphTargetInfluences[browIndex]=browNow;

        // A single-photo portrait is deliberately limited to a small angle.
        const targetYaw=THREE.MathUtils.clamp(s.turn,-1,1)*THREE.MathUtils.degToRad(12)
          +(s.autoAnimate?Math.sin(t*0.34)*THREE.MathUtils.degToRad(4):0);
        const targetPitch=s.autoAnimate?Math.sin(t*0.21)*THREE.MathUtils.degToRad(2.5):0;
        yaw+=(targetYaw-yaw)*0.075;
        pitch+=(targetPitch-pitch)*0.075;
        portraitGroup.rotation.y=yaw;
        portraitGroup.rotation.x=pitch;
        controls.update();
        renderer.render(scene,camera);
      };
      render();

      // Keep references reachable for deterministic teardown.
      cleanupResources.push(()=>{textures.backing.dispose();textures.face.dispose();faceGeometry.dispose();faceMaterial.dispose();backing.geometry.dispose();backing.material.dispose();});
    };
    image.onerror=()=>{if(!disposed) host.dataset.error='Could not load portrait';};
    image.src=photo.url;

    const cleanupResources=[];
    return ()=>{
      disposed=true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      controls.dispose();
      cleanupResources.forEach(fn=>fn());
      renderer.dispose();
      if(renderer.domElement.parentNode===host) host.removeChild(renderer.domElement);
    };
  },[photo.url,landmarks,background]);

  return <div className="three-mount" ref={mountRef} aria-label="Photo-preserving depth-enhanced 2.5D portrait with conservative head motion."/>;
}
