import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

const SEGMENTER_WASM='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const SEGMENTER_MODEL='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
const EYES=[{upper:[159,158,157,160],lower:[145,153,154,144],corners:[33,133]},{upper:[386,387,385,388],lower:[374,380,381,373],corners:[362,263]}];
function rendererMaxTextureSize(){try{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');return gl?.getParameter(gl.MAX_TEXTURE_SIZE)||4096;}catch{return 4096;}}
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const inside=(x,y,poly)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if(((a.y>y)!==(b.y>y))&&(x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x))c=!c;}return c;};

let segmenterPromise=null;
const segmentationCache=new Map();
if(typeof window!=='undefined'){
  window.addEventListener('pagehide',()=>{
    const pending=segmenterPromise;
    segmenterPromise=null;
    segmentationCache.clear();
    pending?.then(task=>task.close()).catch(()=>{});
  },{once:true});
}
async function getSegmenter(){
  if(!segmenterPromise) segmenterPromise=(async()=>{
    const vision=await FilesetResolver.forVisionTasks(SEGMENTER_WASM);
    return ImageSegmenter.createFromOptions(vision,{
      baseOptions:{modelAssetPath:SEGMENTER_MODEL,delegate:'CPU'},
      runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:false
    });
  })().catch(error=>{segmenterPromise=null;throw error;});
  return segmenterPromise;
}
async function segmentPortrait(image,cacheKey){
  if(segmentationCache.has(cacheKey))return segmentationCache.get(cacheKey);
  const task=(async()=>{
    const segmenter=await getSegmenter();
    const result=segmenter.segment(image);
    try{
      const mask=result.categoryMask;
      if(!mask)return null;
      return {data:Uint8Array.from(mask.getAsUint8Array()),width:mask.width,height:mask.height};
    }finally{
      result.close();
    }
  })().catch(error=>{
    console.warn('Portrait segmentation unavailable; original background retained.',error);
    segmentationCache.delete(cacheKey);
    return null;
  });
  segmentationCache.set(cacheKey,task);
  while(segmentationCache.size>3){
    const oldest=segmentationCache.keys().next().value;
    if(oldest===cacheKey)break;
    segmentationCache.delete(oldest);
  }
  return task;
}

function createPhotoTexture(image,mask,background) {
  const maxTexture=rendererMaxTextureSize();
  const scale=Math.min(1,maxTexture/image.naturalWidth,maxTexture/image.naturalHeight);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  if(mask && background!=='original'){
    const maskCanvas=document.createElement('canvas');
    maskCanvas.width=mask.width;maskCanvas.height=mask.height;
    const mctx=maskCanvas.getContext('2d');
    if(mask.width!==image.naturalWidth || mask.height!==image.naturalHeight || mask.data.length!==mask.width*mask.height) throw new Error('Invalid segmentation mask dimensions; using original photo.');
    const imageData=mctx.createImageData(mask.width,mask.height);
    let foreground=0;
    for(let i=0;i<mask.data.length;i++){
      // SelfieSegmenter category 1 is person; soften the binary edge.
      const a=mask.data[i]===1?255:0;if(a)foreground++;
      const j=i*4;imageData.data[j]=255;imageData.data[j+1]=255;imageData.data[j+2]=255;imageData.data[j+3]=a;
    }
    const coverage=foreground/mask.data.length;
    if(!Number.isFinite(coverage)||coverage<0.04||coverage>0.98) throw new Error('Segmentation mask failed foreground validation; using original photo.');
    mctx.putImageData(imageData,0,0);
    const alpha=document.createElement('canvas');
    alpha.width=canvas.width;alpha.height=canvas.height;
    const actx=alpha.getContext('2d');
    actx.filter='blur(1.6px)';
    actx.drawImage(maskCanvas,0,0,canvas.width,canvas.height);
    actx.filter='none';
    const source=ctx.getImageData(0,0,canvas.width,canvas.height);
    const maskPixels=actx.getImageData(0,0,canvas.width,canvas.height).data;
    let visible=0;for(let i=0;i<source.data.length;i+=4){source.data[i+3]=maskPixels[i+3];if(maskPixels[i+3]>32)visible++;}
    if(visible<canvas.width*canvas.height*.035) throw new Error('Segmentation removed too much of the portrait; using original photo.');
    ctx.putImageData(source,0,0);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

function buildPortraitGrid(width,height,landmarks,cols=80,rows=80) {
  const positions=[],uvs=[],indices=[],depths=[],faceWeights=[],eyeWeights=[],eyeCenters=[],mouthWeights=[];
  const points=landmarks.slice(0,468);
  const oval=OVAL.map(i=>landmarks[i]);
  const eyeData=EYES.map(e=>{
    const upper=e.upper.map(i=>landmarks[i]),lower=e.lower.map(i=>landmarks[i]);
    const all=upper.concat(lower);
    return {points:all,center:{x:all.reduce((s,p)=>s+p.x,0)/all.length,y:all.reduce((s,p)=>s+p.y,0)/all.length}};
  });
  const zs=points.map(p=>p.z??0).sort((a,b)=>a-b);
  const zMin=zs[Math.floor(zs.length*.05)],zMax=zs[Math.floor(zs.length*.95)];
  const zSpan=Math.max(1e-5,zMax-zMin);
  for(let y=0;y<=rows;y++) for(let x=0;x<=cols;x++){
    const u=x/cols,v=y/rows;
    const nx=(u-.5),ny=(v-.5);
    let z=0,weight=0;
    if(inside(u,v,oval)){
      // Inverse-distance interpolation from nearby MediaPipe landmarks.
      const nearest=[];
      for(let i=0;i<points.length;i++){
        const p=points[i],d=(p.x-u)**2+(p.y-v)**2;
        if(nearest.length<6){nearest.push({p,d});nearest.sort((a,b)=>b.d-a.d);}
        else if(d<nearest[0].d){nearest[0]={p,d};nearest.sort((a,b)=>b.d-a.d);}
      }
      let sum=0,total=0;
      for(const n of nearest){const w=1/Math.max(1e-5,n.d);sum+=clamp(((n.p.z??0)-zMin)/zSpan)*w;total+=w;}
      const edge= Math.min(...oval.map(p=>Math.hypot((p.x-u)*1.1,p.y-v)));
      weight=smooth(0,.055,edge);
      z=(1-sum/total)*Math.min(width,height)*.075*weight;
    }
    positions.push(nx*width,(.5-v)*height,z);
    uvs.push(u,1-v);depths.push(z);faceWeights.push(weight);
    let eye=0,eyeCenter=.5;
    for(const e of eyeData){
      const d=Math.hypot((e.center.x-u)*1.15,e.center.y-v);
      const influence=Math.exp(-Math.pow(d/.052,2));
      if(influence>eye){eye=influence;eyeCenter=e.center.y;}
    }
    eyeWeights.push(eye*weight);
    eyeCenters.push((.5-eyeCenter)*height);
    const mouth=[61,291,78,308].reduce((m,i)=>Math.max(m,Math.exp(-(((landmarks[i].x-u)**2+(landmarks[i].y-v)**2)/.002))),0);
    mouthWeights.push(mouth*weight);
  }
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const a=y*(cols+1)+x,b=a+1,c=a+cols+1,d=c+1;
    indices.push(a,c,b,b,c,d);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();
  return {geometry:g,base:new Float32Array(positions),depths,faceWeights,eyeWeights,eyeCenters,mouthWeights,cols,rows};
}

export default function FaceStudio({photo,landmarks,smile=0,blink=0,turn=0,autoAnimate=false,background='white'}) {
  const mountRef=useRef(null);
  const [loading,setLoading]=useState(true);
  const [renderError,setRenderError]=useState('');
  const stateRef=useRef({smile,blink,turn,autoAnimate});
  useEffect(()=>{stateRef.current={smile,blink,turn,autoAnimate};},[smile,blink,turn,autoAnimate]);

  useEffect(()=>{
    const host=mountRef.current;if(!host||!photo?.url||!landmarks?.length)return;
    let disposed=false,raf=0,observer=null,controls=null;
    setLoading(true);setRenderError('');
    const scene=new THREE.Scene();
    const bg=background==='white'?'#ffffff':'#b9d9f5';
    scene.background=new THREE.Color(bg);
    const camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,50);
    let renderer;
    try {
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
      renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
      host.appendChild(renderer.domElement);
    } catch(error) {
      console.error('WebGL initialization failed',error);
      setLoading(false);
      setRenderError('This browser could not initialize WebGL. Try enabling hardware acceleration or using a supported browser.');
      return ()=>{disposed=true;};
    }
    const image=new Image();
    const resources=[];
    image.onload=async()=>{
      if(disposed)return;
      const width=2.8*(image.naturalWidth/image.naturalHeight),height=2.8;
      try {
      let mask=null;
      if(background!=='original') mask=await segmentPortrait(image,photo.url);
      if(disposed)return;
      let texture;
      try{texture=createPhotoTexture(image,mask,background);}
      catch(maskError){console.warn('Segmentation rejected; rendering original photograph.',maskError);texture=createPhotoTexture(image,null,'original');}
      resources.push(texture);
      // One continuous grid covers every pixel. The facial region is displaced
      // in depth but remains textured by the same photograph: no oval cutout,
      // disconnected face patch, eye holes or inner-mouth holes.
      const grid=buildPortraitGrid(width,height,landmarks);
      resources.push(grid.geometry);
      const material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,toneMapped:false,transparent:true,depthWrite:true});
      resources.push(material);
      const portrait=new THREE.Mesh(grid.geometry,material);portrait.name='facemotion-portrait-mesh';scene.add(portrait);
      const resize=()=>{
        const w=host.clientWidth||640,h=host.clientHeight||480;
        renderer.setSize(w,h,false);
        const viewHeight=Math.max(height,width/(w/h))*1.08,viewWidth=viewHeight*w/h;
        camera.left=-viewWidth/2;camera.right=viewWidth/2;camera.top=viewHeight/2;camera.bottom=-viewHeight/2;
        camera.position.set(0,0,10);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
      };
      observer=new ResizeObserver(resize);observer.observe(host);resize();
      controls=new OrbitControls(camera,renderer.domElement);
      controls.enableRotate=false;controls.enablePan=false;controls.enableZoom=true;
      controls.enableDamping=true;controls.dampingFactor=.08;
      controls.minZoom=.7;controls.maxZoom=3.5;
      controls.touches.ONE=THREE.TOUCH.PAN;controls.touches.TWO=THREE.TOUCH.DOLLY_PAN;
      const pos=grid.geometry.attributes.position;
      const clock=new THREE.Clock();
      setLoading(false);
      let yaw=0,smileNow=0,blinkNow=0;
      const render=()=>{
        if(disposed)return;raf=requestAnimationFrame(render);
        const t=clock.getElapsedTime(),s=stateRef.current;
        // Slider zero is a strict neutral baseline. Source-photo blendshapes
        // describe the captured expression; they are not animation commands.
        const smileTarget=clamp(s.smile/100);
        const blinkTarget=clamp(s.blink/100);
        const idleBlink=s.autoAnimate?Math.exp(-Math.pow((t%4.8-0.12)/.1,2)):0;
        smileNow+=(clamp(smileTarget+(s.autoAnimate?Math.max(0,Math.sin(t*.7))*.08:0)-0)-smileNow)*.16;
        blinkNow+=(clamp(blinkTarget+idleBlink)-blinkNow)*.24;
        const angle=THREE.MathUtils.clamp(s.turn,-1,1)*THREE.MathUtils.degToRad(12)+(s.autoAnimate?Math.sin(t*.35)*THREE.MathUtils.degToRad(3):0);
        yaw+=(angle-yaw)*.09;
        const arr=pos.array,base=grid.base;
        for(let i=0;i<arr.length/3;i++){
          const k=i*3,w=grid.faceWeights[i],ew=grid.eyeWeights[i],eyeY=grid.eyeCenters[i],mw=grid.mouthWeights[i],z=grid.depths[i];
          // Localized depth reprojection: only the detected head/face region
          // shifts. The photo background and outer portrait boundary stay still.
          const headYaw=Math.sin(yaw)*z*w;
          arr[k]=base[k]-headYaw+Math.sign(base[k])*mw*width*.006*smileNow;
          arr[k+1]=base[k+1]+mw*height*.012*smileNow;
          // Approximate eyelid closure by vertically compressing the original
          // eye pixels around the eye line; no artificial iris or sclera is drawn.
          arr[k+1]+=(eyeY-base[k+1])*ew*.92*blinkNow;
          arr[k+2]=z*Math.cos(yaw);
        }
        pos.needsUpdate=true;
        controls?.update();
        renderer.render(scene,camera);
        if(!host.dataset.rendered)host.dataset.rendered='true';
      };
      render();
      } catch(error) {
        console.error('Portrait renderer failed',error);
        if(!disposed){setLoading(false);setRenderError(error?.message||'The portrait renderer could not initialize.');}
      }
    };
    image.onerror=()=>{if(!disposed){setLoading(false);setRenderError('Could not load this portrait. Please try another image.');}};
    image.src=photo.url;
    return()=>{
      disposed=true;cancelAnimationFrame(raf);observer?.disconnect();controls?.dispose();
      resources.forEach(r=>r.dispose());renderer.dispose();
      if(renderer.domElement.parentNode===host)host.removeChild(renderer.domElement);
    };
  },[photo.url,landmarks,background]);

  return <div className="three-mount" ref={mountRef} data-testid="portrait-renderer" aria-label="Continuous photo-textured portrait mesh with locally estimated facial depth.">
    {loading&&<div className="renderer-status" role="status">Preparing texture · Rendering portrait…</div>}
    {renderError&&<div className="renderer-error" role="alert" data-testid="renderer-error">{renderError}</div>}
  </div>;
}
