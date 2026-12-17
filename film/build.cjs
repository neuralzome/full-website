const fs=require('fs');
fs.mkdirSync('public',{recursive:true});
fs.mkdirSync('output',{recursive:true});
fs.cpSync('node_modules/three','public/three',{recursive:true});
require('child_process').execFileSync('curl',['-fsSL','https://osmos.bot/craft-still.jpg','-o','public/screen.jpg']);
fs.writeFileSync('public/engine.html',"<style>*{margin:0}canvas{width:100%;height:100%}</style><script type=\"importmap\">{\"imports\":{\"three\":\"./three/build/three.module.js\",\"three/addons/\":\"./three/examples/jsm/\"}}</script><body><script type=module>\nimport * as T from 'three';import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';import {loadOssie} from 'https://neuralzome.github.io/oe-ux/ossie.js?v=scene-create';\nconst rig=await loadOssie(),s=new T.Scene(),r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}),c=new T.OrthographicCamera();\ndocument.body.appendChild(r.domElement);r.setSize(1200,1040,false);s.background=new T.Color(0xffffff);s.environment=new T.PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture;s.environmentIntensity=.52;\nconst light=new T.DirectionalLight(0xfffaff,1.06);light.position.set(-3,6,4);s.add(light,rig.model);\nconst pic=await new T.TextureLoader().loadAsync('screen.jpg');pic.colorSpace=T.SRGBColorSpace;\nfunction box(x,y,z,w,h,d,col,rad=.004){const m=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,rad),new T.MeshStandardMaterial({color:col,roughness:.47}));m.position.set(x,y,z);s.add(m);return m}\nconst X=1.03,Y=.98;\nconst deskStart=s.children.length;box(X,Y/2,-.04,.76,Y,.52,0xe5e5e7,.012);box(X,Y,.0,.8,.028,.56,0xf6f6f7);\nbox(X,Y+.026,0,.62,.022,.39,0x999ba1);box(X,Y+.039,-.05,.56,.004,.21,0x202125);box(X,Y+.04,.12,.2,.002,.11,0xbebec2);\nconst lid=box(X,Y+.226,-.165,.61,.39,.016,0x14151a,.008);lid.rotation.x=-.115;\nconst scr=new T.Mesh(new T.PlaneGeometry(.585,.365),new T.MeshBasicMaterial({map:pic}));lid.add(scr);scr.position.z=.009;\nfunction shadow(x,z,w,d){const g=new T.Mesh(new T.PlaneGeometry(w,d),new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(.07,.08,.12,.38*pow(max(0.,1.-length(2.*v-1.)),1.8));}'}));g.rotation.x=-Math.PI/2;g.position.set(x,0,z);s.add(g)}\nshadow(0,0,1.45,1.2);shadow(X,0,1.55,1.22);\nconst ease=t=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(t,1)));\nparent.paintFrame=(_,f)=>{\nconst t=f/47,k=ease((t-.24)/.76),a=1-ease((t-.29)/.38),w=.32*Math.sin(5*Math.PI*t)*a;\ns.children.slice(deskStart,-2).forEach(o=>o.position.x=X+(1.8*(1-ease((t-.54)/.46))));rig.apply({SpL:-.05,SrL:.08+a*(1.04+w),SwL:1.57*a,EpL:-.09-1.89*a,WwL:0,WrL:0,WpL:0,SpR:0,SrR:-.08,SwR:0,EpR:-.1,WwR:0,WrR:0,WpR:0});\nrig.model.position.y=0;rig.model.updateMatrixWorld(true);rig.model.position.y=-new T.Box3().setFromObject(rig.model).min.y;\nconst h=.68+.60*k,x=.25+.23*k,y=1.48-.45*k,ang=.47*k;\nc.left=-h*1200/1040;c.right=-c.left;c.top=h;c.bottom=-h;c.near=.1;c.far=50;c.updateProjectionMatrix();c.position.set(x+10*Math.sin(ang),y+.3+1.65*k,10*Math.cos(ang));c.lookAt(x,y,0);r.render(s,c)\n}\n</script>");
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
fs.writeFileSync('render.jsx',movie.replace('width:1280,height:800','width:1200,height:1040'));
const {bundle}=require('@remotion/bundler'),{renderStill,renderMedia}=require('@remotion/renderer');
(async()=>{
const serveUrl=await bundle({entryPoint:require.resolve('./render.jsx'),outDir:process.cwd()+'/out',enableCaching:true});
for(const panel of [0]){
console.log("Rendering",panel);const opts={serveUrl,inputProps:{panel},composition:{id:'View'+panel,width:1200,height:1040,fps:8,durationInFrames:[1,2].includes(panel)?120:48,props:{panel},defaultProps:{panel}},timeoutInMilliseconds:54000,onBrowserLog:x=>console.log(x.text.slice(0,240)),chromiumOptions:{gl:'swangle'}};
try{await renderMedia({...opts,outputLocation:'output/'+panel+'.mp4',codec:'h264',crf:15,concurrency:1,onProgress:({renderedFrames:n})=>{if(n%30===1)console.log(panel,n)}});
}catch(e){throw e}
}
})().catch(e=>{console.error(e);process.exit(1)})
