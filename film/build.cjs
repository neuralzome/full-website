const fs=require('fs'),{bundle}=require('@remotion/bundler'),{renderStill}=require('@remotion/renderer');
fs.mkdirSync('output');fs.mkdirSync('public');
let html;for(let i=0;i<15;i++){html=require('child_process').execFileSync('curl',['-fsSL','https://osmos.bot/?v=9cd29d2d-proof'+i],{encoding:'utf8'});if(html.includes('sections.at(-1)'))break;require('child_process').execFileSync('sleep',['4'])}
fs.writeFileSync('public/proof.html', html.replace('<head>','<head><base href="https://osmos.bot/"><style>html{scroll-behavior:auto!important}</style>').replace('</body>',`<script>
onload=async()=>{
 await document.fonts.ready;
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const links=[...document.querySelectorAll('header nav a')];
 for(const a of links)a.href=location.href.split('#')[0]+a.hash;
 for(const a of [links[1],links[2],links[0]]){
 a.click();await wait(650);
 console.log('Nav proof',a.hash,document.querySelector('header nav [aria-current]')?.hash,document.querySelector(a.hash).getBoundingClientRect().top,document.querySelectorAll('.hero video').length);
 }
 const film=document.querySelector('.studio');
scrollTo(0,950);await wait(1100);
console.log('QA studio',film.currentTime,film.duration,film.offsetWidth,document.querySelectorAll('.pair a').length);
links[2].click();await wait(700);
const rail=document.querySelector('.reel'),start=rail.scrollLeft;
await wait(600);
console.log('QA rail',start,rail.scrollLeft,rail.children.length);
rail.querySelector('button').click();await wait(800);
console.log('QA selected',document.querySelector('#applications .chapter:not([hidden]) h3').textContent,document.querySelectorAll('#applications .chapter:not([hidden])').length);
links[0].click();await wait(700);parent.finished=true
}
</script></body>`));
fs.writeFileSync('proof.jsx',`import React from 'react';import {registerRoot,Composition,staticFile,delayRender,continueRender} from 'remotion';
function Proof(){React.useEffect(()=>{const id=delayRender();const check=setInterval(()=>{if(window.finished){clearInterval(check);continueRender(id)}},150);return ()=>{clearInterval(check);continueRender(id)}},[]);return <iframe src={staticFile('proof.html')} width={1906} height={1970} style={{border:0}}/>}
registerRoot(()=><Composition id="Proof" width={1906} height={1970} fps={12} durationInFrames={2} component={Proof}/>)`);
(async()=>{const serveUrl=await bundle({entryPoint:require.resolve('./proof.jsx')});await renderStill({serveUrl,composition:{id:'Proof',width:1906,height:1970,fps:12,durationInFrames:2,props:{},defaultProps:{}},output:'output/proof.png',frame:0,onBrowserLog:m=>console.log(m.text.slice(0,200)),chromiumOptions:{gl:'swangle'}})})()