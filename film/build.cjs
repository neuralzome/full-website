const fs=require('fs'),{bundle}=require('@remotion/bundler'),{renderStill}=require('@remotion/renderer');
fs.mkdirSync('output');fs.mkdirSync('public');
const html=require('child_process').execFileSync('curl',['-fsSL','https://osmos.bot/?v=56903212-live'],{encoding:'utf8'});
fs.writeFileSync('public/proof.html', html.replace('<head>','<head><base href="https://osmos.bot/"><style>html{scroll-behavior:auto!important}</style>').replace('</body>',`<script>
onload=async()=>{
 await document.fonts.ready;
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const a=document.querySelector('#applications .tour'),deck=a.querySelector('.deck'),dock=parseFloat(getComputedStyle(deck).top);
 const start=a.getBoundingClientRect().top+scrollY-dock;
 const unit=Math.min(innerHeight,1050),swap=Math.round(unit*.19);
 const target=start+Math.round(unit*1.85)+Math.round(unit*1.28)+2*swap;
 for(const delta of [-swap,-swap/2,0,unit*.85,unit*1.85]){
 scrollTo(0,target+delta);await wait(500);
 const rows=[...a.querySelectorAll('.chapter')];
 console.log("Case proof",delta,dock,rows[1].getBoundingClientRect().top,rows[2].getBoundingClientRect().top,rows[2].querySelector('video').currentTime);
 }
 console.log("page check",document.documentElement.scrollWidth,document.querySelectorAll('.tour.scrolling').length);
 scrollTo(0,0);await wait(1300);parent.finished=true
}
</script></body>`));
fs.writeFileSync('proof.jsx',`import React from 'react';import {registerRoot,Composition,staticFile,delayRender,continueRender} from 'remotion';
function Proof(){React.useEffect(()=>{const id=delayRender();const check=setInterval(()=>{if(window.finished){clearInterval(check);continueRender(id)}},150);return ()=>{clearInterval(check);continueRender(id)}},[]);return <iframe src={staticFile('proof.html')} width={1906} height={1970} style={{border:0}}/>}
registerRoot(()=><Composition id="Proof" width={1906} height={1970} fps={12} durationInFrames={2} component={Proof}/>)`);
(async()=>{const serveUrl=await bundle({entryPoint:require.resolve('./proof.jsx')});await renderStill({serveUrl,composition:{id:'Proof',width:1906,height:1970,fps:12,durationInFrames:2,props:{},defaultProps:{}},output:'output/proof.png',frame:0,onBrowserLog:m=>console.log(m.text.slice(0,200)),chromiumOptions:{gl:'swangle'}})})()