import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FACEMESH_TESSELATION } from '../face-mesh-triangulation.js';

function buildFaceGeometry(landmarks, imageWidth, imageHeight) {
  const width=2.6*(imageWidth/imageHeight),height=2.6;
  const positions=new Float32Array(landmarks.length*3);
  const uvs=new Float32Array(landmarks.length*2);
  for(let i=0;i<landmarks.length;i++){
    const p=landmarks[i];
    positions[i*3]=(p.x-.5)*width;
    positions[i*3+1]=(.5-p.y)*height;
    // MediaPipe z is negative toward the camera. Reverse it for Three.js front-facing depth.
    positions[i*3+2]=-(p.z||0)*width*1.15;
    uvs[i*2]=p.x;
    uvs[i*2+1]=1-p.y;
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
  geometry.setIndex(FACEMESH_TESSELATION);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export default function FaceHead3D({photo,landmarks,wireframe=false}) {
  const hostRef=useRef(null);
  const [status,setStatus]=useState('Building landmark surface…');
  const [error,setError]=useState('');
  useEffect(()=>{
    const host=hostRef.current;
    if(!host||!photo?.url||!landmarks?.length)return;
    let disposed=false,raf=0,observer=null,controls=null,texture=null,geometry=null,material=null,renderer=null;
    const scene=new THREE.Scene();
    scene.background=new THREE.Color('#111522');
    const camera=new THREE.PerspectiveCamera(32,1,.01,100);
    camera.position.set(0,0,7);
    try{
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
      renderer.outputColorSpace=THREE.SRGBColorSpace;
      host.appendChild(renderer.domElement);
    }catch(e){
      setStatus('');
      setError('WebGL could not initialize on this device.');
      return ()=>{disposed=true;};
    }
    const image=new Image();
    image.onload=()=>{
      if(disposed)return;
      try{
        geometry=buildFaceGeometry(landmarks,image.naturalWidth,image.naturalHeight);
        texture=new THREE.Texture(image);
        texture.colorSpace=THREE.SRGBColorSpace;
        texture.needsUpdate=true;
        material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,wireframe,toneMapped:false});
        const mesh=new THREE.Mesh(geometry,material);
        mesh.name='mediapipe-landmark-3d-face-surface';
        scene.add(mesh);
        const sphere=geometry.boundingSphere;
        const radius=Math.max(sphere?.radius||1,.5);
        camera.position.set(0,0,radius*3.3);
        camera.near=radius*.01;camera.far=radius*20;
        camera.lookAt(0,0,0);
        controls=new OrbitControls(camera,renderer.domElement);
        controls.enableDamping=true;
        controls.dampingFactor=.075;
        controls.enablePan=false;
        controls.minDistance=radius*1.25;
        controls.maxDistance=radius*8;
        controls.maxPolarAngle=Math.PI*.88;
        controls.minPolarAngle=Math.PI*.12;
        const resize=()=>{
          const w=host.clientWidth||420,h=host.clientHeight||420;
          renderer.setSize(w,h,false);
          camera.aspect=w/h;
          camera.updateProjectionMatrix();
        };
        observer=new ResizeObserver(resize);observer.observe(host);resize();
        setStatus('3D face surface ready');
        const render=()=>{
          if(disposed)return;
          raf=requestAnimationFrame(render);
          controls?.update();
          renderer.render(scene,camera);
        };
        render();
      }catch(e){
        console.error('Experimental 3D surface failed',e);
        setStatus('');
        setError(e?.message||'Could not build the 3D face surface.');
      }
    };
    image.onerror=()=>{if(!disposed){setStatus('');setError('Could not load the portrait texture.');}};
    image.src=photo.url;
    return()=>{
      disposed=true;cancelAnimationFrame(raf);observer?.disconnect();controls?.dispose();
      geometry?.dispose();material?.dispose();texture?.dispose();renderer?.dispose();
      if(renderer?.domElement.parentNode===host)host.removeChild(renderer.domElement);
    };
  },[photo.url,landmarks,wireframe]);
  return <div ref={hostRef} className="three-mount experimental-head" data-testid="experimental-3d-head" aria-label="Interactive 3D facial surface generated from MediaPipe 3D landmarks">
    {status&&<div className="renderer-status" role="status">{status}</div>}
    {error&&<div className="renderer-error" role="alert" data-testid="renderer-error">{error}</div>}
    <div className="head-mode-caption">EXPERIMENTAL · 468-VERTEX 3D FACE SURFACE · NOT A COMPLETE HEAD</div>
  </div>;
}
