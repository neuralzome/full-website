const fs=require('fs');
fs.mkdirSync('public',{recursive:true});
fs.mkdirSync('output',{recursive:true});
fs.cpSync('node_modules/three','public/three',{recursive:true});
fs.copyFileSync('../sequence-demo.js','public/sequence-demo.js');
let source=fs.readFileSync('../engine.html','utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.170.0/','./three/').replace('<head>','<head><script>window.addEventListener("error",e=>console.log("Engine error",e.message,e.lineno));window.onunhandledrejection=e=>console.log("Engine promise",String(e.reason))</script>').replace('console.error(error);','console.log(String(error),error.stack);');
fs.writeFileSync('public/engine.html',source);
const {bundle}=require('@remotion/bundler'),{renderStill,renderMedia}=require('@remotion/renderer');
(async()=>{
const serveUrl=await bundle({entryPoint:require.resolve('./movie.jsx'),outDir:process.cwd()+'/out',enableCaching:true});
for(const panel of [1,2,5,0,3]){
console.log("Rendering",panel);const opts={serveUrl,composition:{id:'View'+panel,width:1280,height:800,fps:12,durationInFrames:[1,2].includes(panel)?120:96,props:{panel},defaultProps:{panel}},timeoutInMilliseconds:50000,onBrowserLog:x=>console.log(x.text.slice(0,240)),chromiumOptions:{gl:'swiftshader'}};
try{await renderMedia({...opts,outputLocation:'output/'+panel+'.mp4',codec:'h264',crf:24,concurrency:1});
}catch(e){console.log(String(e).slice(0,900))}
}
})().catch(e=>{console.error(e);process.exit(1)})
