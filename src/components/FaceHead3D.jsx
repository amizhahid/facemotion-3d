import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FACEMESH_TESSELATION } from '../face-mesh-triangulation.js';

function buildFaceGeometry(landmarks, imageWidth, imageHeight) {
  const count=Math.min(468,landmarks.length);
  if(count<468) throw new Error('The face mesh is incomplete.');
  const positions=new Float32Array(count*3),uvs=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    const p=landmarks[i];
    positions[i*3]=(p.x-.5)*2.6*(imageWidth/imageHeight);
    positions[i*3+1]=(.5-p.y)*2.6;
    positions[i*3+2]=-(p.z||0)*2.6*(imageWidth/imageHeight)*1.15;
    uvs[i*2]=p.x;uvs[i*2+1]=1-p.y;
  }
  const valid=FACEMESH_TESSELATION.filter(i=>Number.isInteger(i)&&i>=0&&i<count);
  if(valid.length!==FACEMESH_TESSELATION.length||valid.length%3) throw new Error('Invalid face triangle indices.');
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
  geometry.setIndex(valid);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  if(!geometry.boundingSphere||!Number.isFinite(geometry.boundingSphere.radius)) throw new Error('Face geometry bounds are invalid.');
  return geometry;
}

export default function FaceHead3D({photo,landmarks,wireframe=false,resetToken=0}) {
  const hostRef=useRef(null),materialRef=useRef(null),controlsRef=useRef(null),cameraRef=useRef(null),initialRef=useRef(null);
  const [status,setStatus]=useState('Building geometry…');
  const [error,setError]=useState('');
  useEffect(()=>{if(materialRef.current)materialRef.current.wireframe=wireframe;},[wireframe]);
  useEffect(()=>{const c=controlsRef.current,cam=cameraRef.current,initial=initialRef.current;if(c&&cam&&initial){cam.position.copy(initial.position);c.target.copy(initial.target);c.update();}},[resetToken]);
  useEffect(()=>{
    const host=hostRef.current;if(!host||!photo?.url||!landmarks?.length)return;
    let disposed=false,raf=0,observer=null,texture=null,geometry=null,material=null,backMaterial=null,renderer=null,controls=null;
    const scene=new THREE.Scene();scene.background=new THREE.Color('#111522');
    const camera=new THREE.PerspectiveCamera(32,1,.01,100);
    try{
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
      host.appendChild(renderer.domElement);
    }catch(e){setStatus('');setError('WebGL could not initialize on this device.');return ()=>{disposed=true;};}
    const image=new Image();
    image.onload=()=>{
      if(disposed)return;
      try{
        geometry=buildFaceGeometry(landmarks,image.naturalWidth,image.naturalHeight);
        texture=new THREE.Texture(image);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;
        material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,wireframe,toneMapped:false,depthWrite:true});
        materialRef.current=material;
        const mesh=new THREE.Mesh(geometry,material);mesh.name='mediapipe-landmark-3d-face-surface';scene.add(mesh);
        // A full-photo backing plane preserves original eyelid, iris, sclera and mouth pixels
        // wherever the sparse landmark triangulation has openings. It is not a fake eye layer.
        const planeGeometry=new THREE.PlaneGeometry(2.6*(image.naturalWidth/image.naturalHeight),2.6);
        backMaterial=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,toneMapped:false,depthWrite:false});
        const backing=new THREE.Mesh(planeGeometry,backMaterial);backing.position.z=-geometry.boundingSphere.radius*.035;backing.renderOrder=-1;scene.add(backing);
        geometry.computeBoundingBox();
        const center=geometry.boundingBox.getCenter(new THREE.Vector3());
        const sphere=geometry.boundingSphere;
        const radius=Math.max(sphere.radius,.1);
        controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.075;controls.enablePan=false;
        controls.target.copy(center);controls.minDistance=radius*1.25;controls.maxDistance=radius*8;controls.maxPolarAngle=Math.PI*.88;controls.minPolarAngle=Math.PI*.12;
        const resize=()=>{
          const w=host.clientWidth||420,h=host.clientHeight||420;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
          const vFov=THREE.MathUtils.degToRad(camera.fov),hFov=2*Math.atan(Math.tan(vFov/2)*camera.aspect);
          const fit=Math.max(radius/Math.sin(vFov/2),radius/Math.sin(hFov/2))*1.22;
          camera.position.copy(center).add(new THREE.Vector3(0,0,fit));camera.near=Math.max(.001,fit/100);camera.far=fit*20;camera.updateProjectionMatrix();
          controls.target.copy(center);controls.update();
          initialRef.current={position:camera.position.clone(),target:center.clone()};
        };
        observer=new ResizeObserver(resize);observer.observe(host);resize();
        controlsRef.current=controls;cameraRef.current=camera;
        setStatus('Rendering portrait…');
        const render=()=>{if(disposed)return;raf=requestAnimationFrame(render);controls.update();renderer.render(scene,camera);};
        render();
        const onContextLost=(event)=>{event.preventDefault();if(!disposed){setStatus('');setError('WebGL context was lost. Reload the page to render this portrait again.');}};
        renderer.domElement.addEventListener('webglcontextlost',onContextLost);
        requestAnimationFrame(()=>{if(!disposed){setStatus('');host.dataset.rendered='true';}});
      }catch(e){console.error('Experimental 3D surface failed',e);setStatus('');setError(e?.message||'Could not build the 3D face surface.');}
    };
    image.onerror=()=>{if(!disposed){setStatus('');setError('Could not load the portrait texture.');}};
    image.src=photo.url;
    return()=>{disposed=true;cancelAnimationFrame(raf);observer?.disconnect();controls?.dispose();materialRef.current=null;controlsRef.current=null;cameraRef.current=null;geometry?.dispose();material?.dispose();backMaterial?.dispose();texture?.dispose();renderer?.dispose();if(renderer?.domElement.parentNode===host)host.removeChild(renderer.domElement);};
  },[photo.url,landmarks]);
  return <div ref={hostRef} className="three-mount experimental-head" data-testid="experimental-3d-head" aria-label="Interactive 3D facial surface generated from MediaPipe 3D landmarks">
    {status&&<div className="renderer-status" role="status">{status}</div>}
    {error&&<div className="renderer-error" role="alert" data-testid="renderer-error">{error}</div>}
    <div className="head-mode-caption">EXPERIMENTAL · 468-LANDMARK FACE SURFACE · NOT A COMPLETE HEAD</div>
  </div>;
}
