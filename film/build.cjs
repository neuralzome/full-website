const fs=require('fs');
fs.mkdirSync('public',{recursive:true});
fs.mkdirSync('output',{recursive:true});
fs.cpSync('node_modules/three','public/three',{recursive:true});
fs.copyFileSync('../sequence-demo.js','public/sequence-demo.js');
let source=fs.readFileSync('../engine.html','utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.170.0/','./three/').replace('<head>','<head><script>window.addEventListener("error",e=>console.log("Engine error",e.message,e.lineno));window.onunhandledrejection=e=>console.log("Engine promise",String(e.reason))</script>').replace('console.error(error);','console.log(String(error),error.stack);');
source=source.replace("showDemo(initialPanel,.35);","showDemo(initialPanel,.35);console.log('Panel initialized',initialPanel);if([1,2].includes(initialPanel))window.parent.paintFrame=showDemo;").replace("paintDemo();parent.postMessage","paintDemo();console.log('Rig initialized');window.parent.paintFrame=(_,f)=>drawRig(f);parent.postMessage").replace("loadProjectSpace(project);","loadProjectSpace([0,3,5].includes(initialPanel)?project:{name:'Studio',id:'studio'});");
source=source.replace(/const points=\[\];[\s\S]*?paintDemo\(\);console\.log\('Rig initialized'\);window\.parent\.paintFrame=\(_,f\)=>drawRig\(f\);parent.postMessage/,`
const pos=map.cloud.geometry.attributes.position,col=map.cloud.geometry.attributes.color;
const cells=new Map();
for(let i=0;i<pos.count;i++){
 let x=Math.round(pos.getX(i)*4),z=Math.round(pos.getZ(i)*4),y=pos.getY(i),key=x+','+z;
 if(!cells.has(key))cells.set(key,{x,z,blue:0,wall:0,total:0});
 let c=cells.get(key);
 if(Math.abs(y)<.14){c.total++;if(col.getZ(i)>col.getX(i)*1.25)c.blue++}
 if(y>.22&&y<1.7)c.wall++;
}
let candidates=[];
for(const c of cells.values()){
 if(!c.blue||c.wall)continue;
 let score=0;
 for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
 let d=cells.get((c.x+i)+','+(c.z+j)),r=Math.hypot(i,j);
 if(d?.wall)score-=r<2?-0+200:2;
 else if(d?.blue)score+=1+2/(1+r);
 }
 candidates.push([c.x/4,c.z/4,score])
}
const choices=[];
for(const c of candidates.sort((a,b)=>b[2]-a[2]))if(choices.every(d=>Math.hypot(d[0]-c[0],d[1]-c[1])>1.35)&&choices.length<4)choices.push(c);
console.log("Choices",JSON.stringify(choices));
const contact=new THREE.Mesh(new THREE.CircleGeometry(.47,48),new THREE.MeshBasicMaterial({color:0x031435,transparent:true,opacity:.55}));
contact.rotation.x=-Math.PI/2;contact.scale.y=.82;ctx.scene.add(contact);
const block=new THREE.Mesh(new THREE.BoxGeometry(.09,.06,.08),new THREE.MeshStandardMaterial({color:0xffa423,emissive:0x763400}));
const post=new THREE.Mesh(new THREE.BoxGeometry(.115,1,.115),new THREE.MeshStandardMaterial({color:0x425469}));
ctx.scene.add(block,post);
drawRig=t=>{
 sequence.demoSeek(.24);
 const [x,z]=choices[0]||map.spawn;
 const y=new THREE.Raycaster(new THREE.Vector3(x,.19,z),new THREE.Vector3(0,-1,0)).intersectObject(map.mesh,true)[0]?.point.y||0;
 ctx.root.position.set(x,y,z);ctx.root.updateMatrixWorld(true);
 const bb=new THREE.Box3().setFromObject(rig.model);
 ctx.root.position.add(new THREE.Vector3(x-(bb.min.x+bb.max.x)/2,y-bb.min.y,z-(bb.min.z+bb.max.z)/2));console.log("Bounds",JSON.stringify(bb));ctx.root.updateMatrixWorld(true);
 const fixed=ctx.root.position.clone();const hand=rig.links.get("left_gripper_link");
 const point=f=>{sequence.demoSeek(f);ctx.root.position.copy(fixed);ctx.root.updateMatrixWorld(true);return hand.localToWorld(new THREE.Vector3(.001,0,-.165))};
 const grab=point(.5);
 post.scale.y=grab.y-y-.053;post.position.set(grab.x,y+post.scale.y/2,grab.z);
 const u=t/63;
 const tip=point(u);
 const grip=Math.min(1,Math.max(0,(u-.45)*20));
 for(const joint of rig.moving)if(joint.name.includes("left_finger"))joint.child.position.copy(joint.rotationAxis).multiplyScalar(.0475-.019*grip);
 block.position.copy(u<.5?grab:tip);block.quaternion.copy(hand.getWorldQuaternion(new THREE.Quaternion()));if(u<.5)block.quaternion.identity();
 contact.position.set(x,y+.035,z);
 const target=new THREE.Vector3(x,y+.86,z);
 ctx.orbit.target.copy(target);
 camera.position.copy(offset).setY(0).normalize().multiplyScalar(3.12).applyAxisAngle(new THREE.Vector3(0,1,0),0).add(target);
 camera.position.y=y+2.38;camera.lookAt(target);ctx.orbit.update();ctx.invalidate()
};
paintDemo();window.parent.paintFrame=(_,f)=>drawRig(f);parent.postMessage`);
fs.writeFileSync('public/engine.html',source);
const movie=fs.readFileSync('movie.jsx','utf8').replace(/ let sent=false;[\s\S]*?\},\[frame\]\)/,` if(frame===0)console.log('Starting movie',panel);
 const start=Date.now();
 let finished=false;
 function draw(){
 if(finished)return;
 if(!window.paintFrame&&Date.now()-start<42000){setTimeout(draw,50);return}
 if(!window.paintFrame){console.log('Waiting failed',panel, document.querySelector("iframe")?.src);throw Error('No Engine')}
 const t=panel===1||panel===2?Math.min(1,frame/91):panel===0?frame/95:.5-.5*Math.cos(frame/96*Math.PI*2);
 window.paintFrame(panel,frame);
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
console.log("Rendering",panel);const opts={serveUrl,inputProps:{panel},composition:{id:'View'+panel,width:1280,height:800,fps:8,durationInFrames:[1,2].includes(panel)?120:64,props:{panel},defaultProps:{panel}},timeoutInMilliseconds:54000,onBrowserLog:x=>console.log(x.text.slice(0,240)),chromiumOptions:{gl:'swangle'}};
try{await renderMedia({...opts,outputLocation:'output/'+panel+'.mp4',codec:'h264',crf:23,concurrency:1,onProgress:({renderedFrames:n})=>{if(n%30===1)console.log(panel,n)}});
}catch(e){throw e}
}
})().catch(e=>{console.error(e);process.exit(1)})
