import React,{useRef,useLayoutEffect} from 'react';
import {Composition,registerRoot,delayRender,continueRender,staticFile,useCurrentFrame} from 'remotion';
function Demo({panel}){
const frame=useCurrentFrame(), ref=useRef(),ready=useRef(false);
useLayoutEffect(()=>{
 const ticket=delayRender('engine'), w=ref.current.contentWindow;
 let sent=false;
 function draw(){
 if(sent)return;sent=true;
 const t=panel===1||panel===2?Math.min(1,frame/91):.5-.5*Math.cos(frame/96*Math.PI*2);
 w.postMessage({panel,t},'*');
 requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>continueRender(ticket))));
 }
 function receive(e){if(e.source===w&&e.data===([1,2].includes(panel)?'workspace-ready':'rig-ready')){ready.current=true;draw()}}
 window.addEventListener('message',receive);
 if(ready.current)draw();
 return ()=>window.removeEventListener('message',receive)
},[frame])
return <iframe ref={ref} style={{border:0,width:1280,height:800}} src={staticFile('engine.html')+'#'+panel}/>
}
registerRoot(()=> <>{[0,5,1,3,2].map(panel=><Composition key={panel} id={'View'+panel} component={Demo} width={1280} height={800} durationInFrames={panel===1||panel===2?120:96} fps={12} defaultProps={{panel}}/>)}</>)
