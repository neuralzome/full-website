const fs=require('fs');
fs.mkdirSync('public',{recursive:true});
fs.mkdirSync('output',{recursive:true});
fs.cpSync('node_modules/three','public/three',{recursive:true});
fs.copyFileSync('../sequence-demo.js','public/sequence-demo.js');
let source=fs.readFileSync('../engine.html','utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.170.0/','./three/').replace('<head>','<head><script>window.addEventListener("error",e=>console.log("Engine error",e.message,e.lineno));window.onunhandledrejection=e=>console.log("Engine promise",String(e.reason))</script>').replace('console.error(error);','console.log(String(error),error.stack);');
source=source.replace("showDemo(initialPanel,.35);","showDemo(initialPanel,.35);console.log('Panel initialized',initialPanel);if([1,2].includes(initialPanel))window.parent.paintFrame=showDemo;").replace("paintDemo();parent.postMessage","paintDemo();console.log('Rig initialized');window.parent.paintFrame=showDemo;parent.postMessage").replace("loadProjectSpace(project);","loadProjectSpace([0,3].includes(initialPanel)?project:{name:'Studio',id:'studio'});");
// Cut away foreground scan geometry in the Sequencer camera only.
source=source.replace("const points=[];",`if(initialPanel===0){
 map.mesh?.traverse(o=>{
 if(!o.isMesh)return;
 for(const m of [].concat(o.material)){
 m.customProgramCacheKey=()=>"cutaway";m.onBeforeCompile=shader=>{
 shader.fragmentShader="uniform float cutDepth; "+shader.fragmentShader.replace("void main() {","void main() { if(1.0/gl_FragCoord.w < cutDepth) discard;");
 shader.uniforms.cutDepth={value:offset.length()+.42};
 };
 m.needsUpdate=true;
 }
 });
}
const points=[];`);
fs.writeFileSync('public/engine.html',source);
const movie=fs.readFileSync('movie.jsx','utf8').replace(/ let sent=false;[\s\S]*?\},\[frame\]\)/,` if(frame===0)console.log('Starting movie',panel);
 const start=Date.now();
 let finished=false;
 function draw(){
 if(finished)return;
 if(!window.paintFrame&&Date.now()-start<42000){setTimeout(draw,50);return}
 if(!window.paintFrame){console.log('Waiting failed',panel, document.querySelector("iframe")?.src);throw Error('No Engine')}
 const t=panel===1||panel===2?Math.min(1,frame/91):.5-.5*Math.cos(frame/96*Math.PI*2);
 window.paintFrame(panel,t);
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
console.log("Rendering",panel);const opts={serveUrl,inputProps:{panel},composition:{id:'View'+panel,width:1280,height:800,fps:12,durationInFrames:[1,2].includes(panel)?120:96,props:{panel},defaultProps:{panel}},timeoutInMilliseconds:54000,onBrowserLog:x=>console.log(x.text.slice(0,240)),chromiumOptions:{gl:'swangle'}};
try{await renderMedia({...opts,outputLocation:'output/'+panel+'.mp4',codec:'h264',crf:27,concurrency:1,onProgress:({renderedFrames:n})=>{if(n%30===1)console.log(panel,n)}});
}catch(e){throw e}
}
})().catch(e=>{console.error(e);process.exit(1)})
