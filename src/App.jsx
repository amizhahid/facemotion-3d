import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';
import FaceStudio from './components/FaceStudio.jsx';
import FaceHead3D from './components/FaceHead3D.jsx';
import StylizedAvatar from './components/StylizedAvatar.jsx';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export default function App() {
  const inputRef = useRef(null);
  const landmarkerRef = useRef(null);
  const [photo, setPhoto] = useState(null);
  const [face, setFace] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [smile, setSmile] = useState(0);
  const [blink, setBlink] = useState(0);
  const [turn, setTurn] = useState(0);
  const [autoAnimate, setAutoAnimate] = useState(false);
  const [background, setBackground] = useState('original');
  const [error, setError] = useState('');
  const [renderMode,setRenderMode]=useState('portrait');
  const [wireframe,setWireframe]=useState(false);
  const [cameraReset,setCameraReset]=useState(0);

  useEffect(() => {
    return () => {
      if (photo?.url) URL.revokeObjectURL(photo.url);
    };
  }, [photo?.url]);

  useEffect(() => () => {
    landmarkerRef.current?.close?.();
    landmarkerRef.current = null;
  }, []);

  const getLandmarker = useCallback(async () => {
    if (landmarkerRef.current) return landmarkerRef.current;
    setStatus('Loading face detection model…');
    const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
    const task = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });
    landmarkerRef.current = task;
    return task;
  }, []);

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    if (!file.type.startsWith('image/')) { setError('Please choose an image file.'); return; }
    if (file.size > 12 * 1024 * 1024) { setError('Please use an image smaller than 12 MB.'); return; }
    setBusy(true); setStatus('Preparing your portrait…');
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = async () => {
      try {
        const detector = await getLandmarker();
        setStatus('Detecting facial landmarks…');
        const result = detector.detect(image);
        if (!result.faceLandmarks?.length) throw new Error('No face detected. Try a clear, front-facing portrait with one visible face.');
        const landmarks = result.faceLandmarks[0].map(({ x, y, z }) => ({ x, y, z }));
        setPhoto({ url, width: image.naturalWidth, height: image.naturalHeight, name: file.name });
        setFace({ landmarks });
        setSmile(0); setBlink(0); setTurn(0); setAutoAnimate(false); setStatus('Face detected · preparing renderer…');
      } catch (e) {
        URL.revokeObjectURL(url);
        setError(e?.message || 'Could not process this image.'); setStatus('');
      } finally { setBusy(false); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); setError('Could not read this image.'); setBusy(false); setStatus(''); };
    image.src = url;
  };

  const reset = () => { setSmile(0); setBlink(0); setTurn(0); setAutoAnimate(false); setCameraReset(v=>v+1); };

  const switchMode = mode => { setAutoAnimate(false); setRenderMode(mode); };
  const requestTurn = value => { setAutoAnimate(false); setTurn(value); if (renderMode !== 'portrait') setCameraReset(v => v + 1); };
  const buildId = __BUILD_ID__;
  const portraitControlsEnabled = Boolean(face) && renderMode !== 'head';

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top" aria-label="FaceMotion home"><span className="brand-mark"><i></i><i></i><i></i></span><span>FaceMotion <b>3D</b></span></a>
      <div className="topbar-right"><span className="privacy-pill"><span className="status-dot"/> Runs privately in your browser</span><a className="github-link" href="https://github.com/amizhahid/facemotion-3d" target="_blank" rel="noreferrer">GitHub ↗</a></div>
    </header>

    <section className="intro" id="top">
      <div className="eyebrow"><span/> YOUR PHOTO. A NEW DIMENSION.</div>
      <h1>Bring your face <em>to life.</em></h1>
      <p>Turn one portrait into a depth-enhanced face experience. Explore subtle head movement and shape expressions — right in your browser.</p>
    </section>

    <section className="workspace">
      <div className="viewer-card">
        <div className="viewer-topline"><div><span className="live-dot"/> 3D FACE STUDIO</div><span className="viewer-hint">{renderMode==='head'?'DRAG TO INSPECT · EXPERIMENTAL MESH':renderMode==='avatar'?'DRAG TO ROTATE HEAD · BODY FIXED':'2.5D DEPTH · LOCAL PHOTO WARP'}</span></div>
        {face&&<div className="render-mode-switch" role="group" aria-label="Rendering mode">
          <button type="button" className={renderMode==='portrait'?'active':''} onClick={()=>switchMode('portrait')} aria-pressed={renderMode==='portrait'}>2.5D Portrait</button>
          <button type="button" className={renderMode==='avatar'?'active':''} onClick={()=>switchMode('avatar')} aria-pressed={renderMode==='avatar'}>Stylized 3D Avatar</button>
          <button type="button" className={renderMode==='head'?'active':''} onClick={()=>switchMode('head')} aria-pressed={renderMode==='head'}>Experimental Mesh Inspection</button>
          {renderMode==='head'&&<button type="button" className={wireframe?'active':''} onClick={()=>setWireframe(v=>!v)} aria-pressed={wireframe}>Wireframe</button>}
        </div>}
        <div className="viewer-stage">
          {face && photo ? (renderMode==='head' ? <FaceHead3D photo={photo} landmarks={face.landmarks} wireframe={wireframe} resetToken={cameraReset}/> : renderMode==='avatar' ? <StylizedAvatar smile={smile} blink={blink} turn={turn} autoAnimate={autoAnimate} resetToken={cameraReset}/> : <FaceStudio photo={photo} landmarks={face.landmarks} smile={smile} blink={blink} turn={turn} autoAnimate={autoAnimate} background={background}/>) : <div className="empty-state">
            <div className="face-orbit"><div className="orbit-ring ring-one"/><div className="orbit-ring ring-two"/><div className="face-placeholder"><div className="placeholder-eyes"><i/><i/></div><div className="placeholder-nose"/><div className="placeholder-mouth"/></div><span className="spark spark-a">✦</span><span className="spark spark-b">✧</span></div>
            <h2>Your 3D face starts here</h2><p>Upload a clear, front-facing photo to create your model.</p>
            <button className="primary-button" onClick={() => inputRef.current?.click()} disabled={busy}><span>＋</span> Upload a photo</button>
            <small>JPG, PNG or WebP · Up to 12 MB</small>
          </div>}
          {face && photo && <div className="model-tag synthetic-preview-label">SYNTHETIC PREVIEW</div>}
          {busy && <div className="processing"><div className="spinner"/><span>{status}</span></div>}

        </div>
        <div className="viewer-footer"><span>{photo ? photo.name : 'NO MODEL LOADED'}</span><div><button className="icon-button" title="Reset expressions" onClick={reset} disabled={!face}>↺ <span>Reset</span></button><button className="icon-button" title="Upload another photo" onClick={() => inputRef.current?.click()}>＋ <span>Change photo</span></button></div></div>
      </div>

      <aside className="control-panel">
        <div className="panel-heading"><div><span className="section-kicker">CUSTOMIZE</span><h2>Expressions</h2></div><span className="panel-icon">✳</span></div>
        <p className="panel-description">{renderMode==='head'?'Experimental 468-landmark surface inspection. This is not a complete head.':renderMode==='avatar'?'Stylized procedural head rig. Drag the head; the neck, shoulders and background stay fixed.':'Approximate facial motion on the original photo. The full image remains the texture.'}</p>
        <div className="background-picker"><span>BACKGROUND</span><div><button type="button" className={background === 'original' ? 'selected' : ''} onClick={() => setBackground('original')} disabled={renderMode!=='portrait'} aria-pressed={background === 'original'}>Original Background</button><button type="button" className={background === 'white' ? 'selected' : ''} onClick={() => setBackground('white')} disabled={renderMode!=='portrait'} aria-pressed={background === 'white'}><i className="swatch swatch-white"/> White</button><button type="button" className={background === 'blue' ? 'selected' : ''} onClick={() => setBackground('blue')} disabled={renderMode!=='portrait'} aria-pressed={background === 'blue'}><i className="swatch swatch-blue"/> Blue</button></div></div>
        <div className="control-group"><div className="control-label"><span className="control-symbol">⌣</span><div><b>Smile</b><small>Lift the corners of the mouth</small></div><output>{Math.round(smile)}%</output></div><input aria-label="Smile amount" type="range" min="0" max="100" value={smile} onChange={e => setSmile(Number(e.target.value))} style={{'--range': smile + '%'}} disabled={!portraitControlsEnabled}/><div className="range-ends"><span>Neutral</span><span>Big smile</span></div></div>
        <div className="control-group"><div className="control-label"><span className="control-symbol eye-symbol">◉</span><div><b>Blink</b><small>Close both eyes</small></div><output>{Math.round(blink)}%</output></div><input aria-label="Blink amount" type="range" min="0" max="100" value={blink} onChange={e => setBlink(Number(e.target.value))} style={{'--range': blink + '%'}} disabled={!portraitControlsEnabled}/><div className="range-ends"><span>Open</span><span>Closed</span></div></div>
        <div className="panel-divider"/>
        <div className="quick-title">FACE MOVEMENT</div>
        <div className="movement-grid">
          <button onClick={() => requestTurn(-1)} disabled={!portraitControlsEnabled}>← Turn left</button>
          <button onClick={() => requestTurn(1)} disabled={!portraitControlsEnabled}>Turn right →</button>
          <button onClick={() => requestTurn(0)} disabled={!face}>{renderMode==='head'?'↔ Center view':'↔ Center'}</button>
          <button className={autoAnimate ? 'auto-active' : ''} onClick={() => {setTurn(0);if(renderMode==='avatar') setCameraReset(v=>v+1);setAutoAnimate(v => !v)}} disabled={!portraitControlsEnabled}>{autoAnimate ? 'Ⅱ Stop auto' : '▶ Auto motion'}</button>
        </div>
        <div className="panel-divider"/>
        <div className="quick-title">QUICK EXPRESSIONS</div>
        <div className="preset-grid"><button onClick={() => {setSmile(0);setBlink(0)}} disabled={!portraitControlsEnabled}><span>😐</span> Neutral</button><button onClick={() => {setSmile(85);setBlink(0)}} disabled={!portraitControlsEnabled}><span>😊</span> Smile</button><button onClick={() => {setSmile(0);setBlink(100)}} disabled={!portraitControlsEnabled}><span>😑</span> Blink</button><button onClick={() => {setSmile(65);setBlink(35)}} disabled={!portraitControlsEnabled}><span>😄</span> Happy</button></div>
        <div className="tip-box"><span>✦</span><p><b>Pro tip</b> Use a well-lit photo with your face looking directly at the camera for the best result.</p></div>
        <button className="secondary-upload" onClick={() => inputRef.current?.click()} disabled={busy}><span>↑</span> {face ? 'Upload another photo' : 'Choose a photo'}</button>
        {error && <div className="error-message" role="alert">{error}</div>}
        {status && !busy && <div className="status-message">{status}</div>}
      </aside>
    </section>

    <section className="steps-row"><div><span>01</span><b>Upload</b><small>Choose one portrait</small></div><i>→</i><div><span>02</span><b>Reconstruct</b><small>Detect facial geometry</small></div><i>→</i><div><span>03</span><b>Animate</b><small>Make it your own</small></div></section>
    <footer className="footer"><span>© 2026 FaceMotion 3D · Build {buildId}</span><span>Made for curious faces. <a href="https://github.com/amizhahid/facemotion-3d" target="_blank" rel="noreferrer">Open source ↗</a></span></footer>
    <input ref={inputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {handleFile(e.target.files?.[0]);e.target.value='';}} />
  </main>;
}
