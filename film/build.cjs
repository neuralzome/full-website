const fs=require('fs');
fs.mkdirSync('public',{recursive:true});
fs.mkdirSync('output',{recursive:true});
fs.cpSync('node_modules/three','public/three',{recursive:true});
fs.copyFileSync('../sequence-demo.js','public/sequence-demo.js');
let source=fs.readFileSync('../engine.html','utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.170.0/','./three/').replace('<head>','<head><script>window.addEventListener("error",e=>console.log("Engine error",e.message,e.lineno));window.onunhandledrejection=e=>console.log("Engine promise",String(e.reason))</script>').replace('console.error(error);','console.log(String(error),error.stack);');
source=source.replace("showDemo(initialPanel,.35);","showDemo(initialPanel,.35);console.log('Panel initialized',initialPanel);if([1,2].includes(initialPanel))window.parent.paintFrame=showDemo;").replace("paintDemo();parent.postMessage","paintDemo();console.log('Rig initialized');window.parent.paintFrame=showDemo;parent.postMessage").replace("loadProjectSpace(project);","loadProjectSpace([0,3,5].includes(initialPanel)?project:{name:'Studio',id:'studio'});");
source=source.replace(/const points=\[\];[\s\S]*?paintDemo\(\);parent.postMessage/,`
const floor=new THREE.Raycaster(new THREE.Vector3(map.spawn[0],.22,map.spawn[1]),new THREE.Vector3(0,-1,0));
const y=floor.intersectObject(map.mesh,true)[0]?.point.y||0;
const contact=new THREE.Mesh(new THREE.CircleGeometry(.47,48),new THREE.MeshBasicMaterial({color:0x031435,transparent:true,opacity:.55}));
contact.rotation.x=-Math.PI/2;contact.scale.y=.82;ctx.scene.add(contact);
drawRig=t=>{
 sequence.demoSeek(.24);
 ctx.root.position.set(map.spawn[0],y,map.spawn[1]);ctx.root.updateMatrixWorld(true);
 const bb=new THREE.Box3().setFromObject(rig.model);
 ctx.root.position.y+=y-bb.min.y;ctx.root.updateMatrixWorld(true);
 contact.position.set(map.spawn[0],y+.035,map.spawn[1]);
 const target=new THREE.Vector3(map.spawn[0],y+.8,map.spawn[1]);
 ctx.orbit.target.copy(target);
 camera.position.copy(offset).setY(0).normalize().multiplyScalar(2.45).applyAxisAngle(new THREE.Vector3(0,1,0),t*Math.PI*2).add(target);
 camera.position.y=y+2.38;camera.lookAt(target);ctx.orbit.update();ctx.invalidate()
};
paintDemo();parent.postMessage`);
fs.writeFileSync('public/engine.html',source);
const movie=fs.readFileSync('movie.jsx','utf8').replace(/ let sent=false;[\s\S]*?\},\[frame\]\)/,` if(frame===0)console.log('Starting movie',panel);
 const start=Date.now();
 let finished=false;
 function draw(){
 if(finished)return;
 if(!window.paintFrame&&Date.now()-start<42000){setTimeout(draw,50);return}
 if(!window.paintFrame){console.log('Waiting failed',panel, document.querySelector("iframe")?.src);throw Error('No Engine')}
 const t=panel===1||panel===2?Math.min(1,frame/91):panel===0?frame/95:.5-.5*Math.cos(frame/96*Math.PI*2);
 window.paintFrame(panel,frame/8);
 setTimeout(()=>{if(!finished){finished=true;continueRender(ticket)}},frame===0?800:65)
 }
 draw();
 return ()=>{if(!finished){finished=true;continueRender(ticket)}}
},[frame])`);
fs.writeFileSync('render.jsx',movie);
const {bundle}=require('@remotion/bundler'),{renderStill,renderMedia}=require('@remotion/renderer');
(async()=>{
const serveUrl=await bundle({entryPoint:require.resolve('./render.jsx'),outDir:process.cwd()+'/out',enableCaching:true});
for(const panel of [0]){
console.log("Rendering",panel);const opts={serveUrl,inputProps:{panel},composition:{id:'View'+panel,width:1280,height:800,fps:12,durationInFrames:[1,2].includes(panel)?120:8,props:{panel},defaultProps:{panel}},timeoutInMilliseconds:54000,onBrowserLog:x=>console.log(x.text.slice(0,240)),chromiumOptions:{gl:'swangle'}};
try{await renderMedia({...opts,outputLocation:'output/'+panel+'.mp4',codec:'h264',crf:13,concurrency:1,onProgress:({renderedFrames:n})=>{if(n%30===1)console.log(panel,n)}});
}catch(e){throw e}
}
})().catch(e=>{console.error(e);process.exit(1)})
