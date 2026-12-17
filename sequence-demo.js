import {mountTrajectoryTemplates} from 'https://neuralzome.github.io/oe-ux/trajectory-templates.js?v=ossie-controls-2';
import {mountPosePreview} from 'https://neuralzome.github.io/oe-ux/pose-preview.js?v=ossie-controls-2';
import {mountPoseLibrary} from 'https://neuralzome.github.io/oe-ux/pose-library.js?v=ossie-controls-2';
import {mountSequencerCameraEditor,captureTargetTracks} from 'https://neuralzome.github.io/oe-ux/sequencer-camera-editor.js?v=direct-camera-1';
import {sfx} from 'https://neuralzome.github.io/oe-ux/ui-sfx.js?v=key-feedback-2';
import {channels,copyKeyframeGroup,deleteKeyframeGroup,pasteKeyframeGroup,scaleKeyframeGroup,intersectsSelection} from 'https://neuralzome.github.io/oe-ux/keyframe-groups.js?v=ossie-controls-2';
import {keyframeShortcut,keyframeInsertShortcut} from 'https://neuralzome.github.io/oe-ux/keyframe-shortcuts.js?v=universal-insert-1';
import {updateSavedAction} from 'https://neuralzome.github.io/oe-ux/action-autosave.js?v=1';
import {openActionShare} from 'https://neuralzome.github.io/oe-ux/action-share.js?v=ossie-controls-2';
import {projectStorage} from 'https://neuralzome.github.io/oe-ux/project-storage.js?v=ossie-controls-2';
import {mountPathAuthoring} from 'https://neuralzome.github.io/oe-ux/path-authoring.js?v=ui-sync-1';
import {prepareApproach,advanceApproach} from 'https://neuralzome.github.io/oe-ux/action-approach.js?v=ui-sync-1';
import {mountControlInput} from 'https://neuralzome.github.io/oe-ux/control-input.js?v=ossie-controls-2';
import { mountWaypoint } from 'https://neuralzome.github.io/oe-ux/waypoint.js?v=ossie-controls-2';
import { stepBase } from 'https://neuralzome.github.io/oe-ux/base-motion.js?v=ui-sync-1';
import { mountMotionPaths } from 'https://neuralzome.github.io/oe-ux/motion-paths.js?v=ossie-controls-2';
import { mountPosing } from 'https://neuralzome.github.io/oe-ux/posing.js?v=ossie-controls-2';
import { tracks, allTracks, copyTracks, sampleAction, validateAction, retimeTrack } from 'https://neuralzome.github.io/oe-ux/actions.js?v=ossie-controls-2';
import { mountControlOrder } from 'https://neuralzome.github.io/oe-ux/control-order.js?v=motion-tracks';
const bodyTracks=allTracks.filter(id=>id!=='camera');
const fps = 30;
const limit = 18000;
const storageKey = 'oe-ux.ossie-action.v1';
const radians = Math.PI / 180;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function mountSequencer(panel) {
  const get = id => document.getElementById('sequence-' + id);
  const inputPanel=document.getElementById('window-input');
  document.addEventListener('oe-map-tool-active',()=>setActive(false));
  document.addEventListener('oe-path-authoring',()=>setActive(false));
  const modeField=document.getElementById('input-mode');
  const teleopButton=document.getElementById('teleop-toggle');
  let cameraEditor;
  let keyframeFocus=false;
  for(const type of ['pointerdown','focusin'])document.addEventListener(type,event=>{if(event.target!==document.body)keyframeFocus=panel.contains(event.target)||Boolean(cameraEditor?.target==='camera'&&event.target.closest('#viewport'));},true);
  let posing,active=false,clipboard;let controlsUI,posePreview,poseLibrary,trajectoryTemplates;let previewSpeed=1;
  const visible=()=>Boolean(panel.closest('#workspace')||inputPanel.closest('#workspace')||document.getElementById('window-presets').closest('#workspace')||document.querySelector('#workspace .behavior-editor'));
  const inputVisible=()=>Boolean(inputPanel.closest('#workspace'));
  const lane = get('lane');
  const keyTrack = get('keys');
  const name = get('name');
  let robot;
  let pose;
  let end = 180;
  let frame = 0;
  let keys = [];
  let selected;
  let selectedTrack=null;const multi=new Map();let selectionAnchor=null;
  let execution='preview';
  let paths;
  let waypoint;
  let duplicatePending = false;
  let playing = false;let approach=null;
  let recording = false;
  let runningFrame = 0;
  let lastTime;
  const held = new Set();
  const driveKeys = new Set(['w', 'a', 's', 'd', 'q', 'e']);
  const jointFields = new Map();
  let home;
  let wasVisible = false;
  let padDriving=false;
  let actionId='';
  let selectedTracks=[...bodyTracks];
  let visibleTracks=[...allTracks];
  let reorder;

  function draft(){return {version:2,id:actionId,name:name.value,end,keys,selectedTracks,visibleTracks,...(robot?.sceneCamera?{cameraSetup:robot.sceneCamera.read()}:{} )};}
  const undo=[],redo=[];let historyReady=false,lastSaved='';
  function historySnapshot(){return JSON.stringify(draft());}
  function restoreHistory(stack,opposite){if(!robot||!stack.length)return;opposite.push(historySnapshot());historyReady=false;loadData(JSON.parse(stack.pop()));historyReady=true;lastSaved=historySnapshot();updateHistory();keyframeFocus=true;}
  function updateHistory(){document.getElementById('keyframe-undo')?.toggleAttribute('disabled',!undo.length);document.getElementById('keyframe-redo')?.toggleAttribute('disabled',!redo.length);}
  function save() {
    const next=historySnapshot();
    if(historyReady&&lastSaved&&next!==lastSaved){undo.push(lastSaved);if(undo.length>60)undo.shift();redo.length=0;}
    lastSaved=next;updateHistory();
    try {
      projectStorage.setItem(storageKey,JSON.stringify(draft()));
      const updated=updateSavedAction(actionLibrary(),actionId,draft());
      if(updated){projectStorage.setItem('oe-ux.actions.v2',JSON.stringify(updated));refreshLibrary();refreshPresets();}
    } catch {get('action-status').textContent='Save needs attention · open Project storage';}
  }
  function actionLibrary(){try{const data=JSON.parse(projectStorage.getItem('oe-ux.actions.v2'));return Array.isArray(data)?data:[];}catch{return [];}}
  function refreshLibrary(){const placeholder=new Option('Saved actions…','');placeholder.hidden=true;get('library').dataset.emptyText='No saved actions';get('library').replaceChildren(placeholder,...actionLibrary().map(item=>new Option(item.name,item.id)));get('library').value=actionId;get('delete-action').disabled=!actionId;window.dispatchEvent(new Event('oe-actions-changed'));}
  function loadData(saved,{libraryId=saved.id}={}){multi.clear();selectionAnchor=null;
    const action=validateAction(saved,robot.controls,home,robot.factory.bounds);
    stopPlayback();stopRecording();setActive(false);
    actionId=actionLibrary().some(item=>item.id===libraryId)?libraryId:'';
    if(action.cameraSetup)robot.sceneCamera?.applyFromTimeline(action.cameraSetup);
    keys=action.keys;end=action.end;name.value=action.name;selected=undefined;selectedTrack=null;frame=0;runningFrame=0;
    selectedTracks=Array.isArray(saved.selectedTracks)?saved.selectedTracks.filter(id=>allTracks.includes(id)):[...new Set(keys.flatMap(key=>key.tracks))];
    visibleTracks=Array.isArray(saved.visibleTracks)?saved.visibleTracks.filter(id=>allTracks.includes(id)):[...allTracks];syncTracks();syncFields();refreshKeys();if(keys.some(k=>k.tracks.includes('camera'))){const camera=sampleAction(keys,0,pose,robot.controls).camera;if(camera)robot.sceneCamera?.applyFromTimeline(camera);}save();
  }
  function load() {try{const saved=JSON.parse(projectStorage.getItem(storageKey));if(saved)loadData(saved);}catch{} }
  function capturePose(){return {...structuredClone(pose),...(robot.sceneCamera?{camera:robot.sceneCamera.read()}:{} )};}
  function applyCamera(){if(pose.camera&&keys.some(k=>k.tracks.includes('camera')))robot.sceneCamera?.applyFromTimeline(pose.camera);}
  function upsert(at, values, chosen=selectedTracks) {
    if(!chosen.length)return undefined;
    let key=keys.find(item=>item.frame===at);
    if(key){key.pose=copyTracks(key.pose,values,chosen,robot.controls);key.tracks=[...new Set([...(key.tracks??allTracks),...chosen])];}
    else{key={frame:at,pose:structuredClone(values),tracks:[...chosen]};keys.push(key);keys.sort((a,b)=>a.frame-b.frame);}
    return key;
  }
  function poseAt(at){return sampleAction(keys,at,pose,robot.controls);}
  function syncTracks(){
    for(const input of get('tracks').querySelectorAll('input'))input.checked=(input.dataset.scope==='key'?selectedTracks:visibleTracks).includes(input.value);
    for(const [id,chosen]of [['all-parts',selectedTracks],['all-visible',visibleTracks]]){get(id).checked=chosen.length===allTracks.length;get(id).indeterminate=chosen.length>0&&chosen.length<allTracks.length;}
    panel.querySelector('.key-parts summary').textContent='Parts';
    get('insert').disabled=cameraEditor?.target!=='camera'&&!selectedTracks.length;paths?.schedule();
  }
  for(const [id,label]of tracks){const row=document.createElement('div');row.className='parts-grid';const text=document.createElement('span');text.textContent=label;row.append(text);for(const scope of ['key','visible']){const input=document.createElement('input');input.type='checkbox';input.value=id;input.dataset.scope=scope;input.setAttribute('aria-label',(scope==='key'?'Keyframe ':'Show ')+label);input.onchange=()=>{const chosen=[...get('tracks').querySelectorAll('input[data-scope="'+scope+'"]:checked')].map(x=>x.value);if(scope==='key')selectedTracks=chosen;else visibleTracks=chosen;syncTracks();refreshKeys();save();};row.append(input);}get('tracks').append(row);}
  get('all-parts').onchange=event=>{selectedTracks=event.target.checked?[...allTracks]:[];syncTracks();save();};
  get('all-visible').onchange=event=>{visibleTracks=event.target.checked?[...allTracks]:[];syncTracks();refreshKeys();save();};syncTracks();
  get('new').onclick=()=>{if(!robot)return;multi.clear();selectionAnchor=null;stopPlayback();stopRecording();setActive(false);keys=[];selected=undefined;selectedTrack=null;actionId='';frame=0;end=180;name.value='Untitled action';selectedTracks=[...bodyTracks];visibleTracks=[...allTracks];syncTracks();syncFields();refreshKeys();refreshLibrary();save();};
  function saveAction(asNew=false){if(!robot)return;const library=actionLibrary();if(asNew||!actionId)actionId=crypto.randomUUID();const action={...draft(),id:actionId,name:name.value.trim()||'Untitled action'};const index=library.findIndex(x=>x.id===actionId);if(index<0)library.push(action);else library[index]=action;try{projectStorage.setItem('oe-ux.actions.v2',JSON.stringify(library));refreshPresets();get('action-status').textContent='Saved';}catch{get('action-status').textContent='Storage full · export action';}refreshLibrary();save();}
  get('save').onclick=()=>saveAction();get('save-as').onclick=()=>saveAction(true);
  get('library').onchange=event=>{const action=actionLibrary().find(x=>x.id===event.target.value);if(!action||!robot)return;try{loadData(action);actionId=action.id;refreshLibrary();get('action-status').textContent='Opened';}catch{get('action-status').textContent='Could not open action';}};
  get('delete-action').onclick=()=>{const library=actionLibrary().filter(x=>x.id!==actionId);try{projectStorage.setItem('oe-ux.actions.v2',JSON.stringify(library));}catch{}actionId='';refreshLibrary();refreshPresets();get('action-status').textContent='Removed saved copy · current action retained';};
  get('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(draft(),null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=(name.value.replace(/[^a-z0-9 -]/gi,'').trim()||'osmos-action')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  get('import').onclick=()=>get('file').click();get('file').onchange=async event=>{const file=event.target.files[0];event.target.value='';if(!file||!robot)return;try{if(file.size>8000000)throw Error('Too large');loadData(JSON.parse(await file.text()),{libraryId:''});actionId='';refreshLibrary();get('action-status').textContent='Imported · save to keep in library';}catch{get('action-status').textContent='Could not import action';}};
  const parts=panel.querySelector('.key-parts');
  parts.addEventListener('toggle',()=>{const menu=parts.querySelector('.key-parts-panel');if(!parts.open){if(menu.matches(':popover-open'))menu.hidePopover();return;}menu.showPopover();const r=parts.querySelector('summary').getBoundingClientRect();menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,r.right-menu.offsetWidth))+'px';menu.style.top=Math.max(38,r.top-menu.offsetHeight-5)+'px';});
  parts.addEventListener('keydown',event=>{if(event.key==='Escape'){parts.open=false;parts.querySelector('summary').focus();event.stopPropagation();}});
  document.addEventListener('pointerdown',event=>{if(!parts.contains(event.target))parts.open=false;});
  refreshLibrary();

  function builtins(){
    if(!robot)return [];
    const parts=allTracks.filter(id=>id!=='base');
    const clampJoint=(pose,id,value)=>{const c=robot.controls.find(c=>c.id===id);if(c)pose.joints[id]=clamp(value,...c.limits);};
    const ready=structuredClone(home),left=structuredClone(home),right=structuredClone(home),arm=structuredClone(home);
    clampJoint(left,'NwC',(home.joints.NwC??0)+.4);clampJoint(right,'NwC',(home.joints.NwC??0)-.4);clampJoint(arm,'SpR',(home.joints.SpR??0)-.3);
    return [{id:'ready',name:'Ready pose',end:1,selectedTracks:parts,keys:[{frame:0,pose:ready,tracks:parts}]},{id:'head-scan',name:'Head scan',end:120,selectedTracks:['Head'],keys:[{frame:0,pose:ready,tracks:['Head']},{frame:30,pose:left,tracks:['Head']},{frame:90,pose:right,tracks:['Head']},{frame:120,pose:ready,tracks:['Head']}]},{id:'arm-motion',name:'Arm motion',end:90,selectedTracks:['Right arm'],keys:[{frame:0,pose:ready,tracks:['Right arm']},{frame:45,pose:arm,tracks:['Right arm']},{frame:90,pose:ready,tracks:['Right arm']}]}];
  }
  const presetSearch=document.getElementById('preset-search');
  function presetOrder(){try{return JSON.parse(projectStorage.getItem('oe-ux.preset-order'))||{};}catch{return {};}}
  function orderPresets(heading,items){const order=presetOrder()[heading]||[];return [...items].sort((a,b)=>{const rank=id=>order.includes(id)?order.indexOf(id):order.length;return rank(a.id)-rank(b.id);});}
  function movePreset(heading,id,offset){const source=heading==='Samples'?builtins():actionLibrary();const order=orderPresets(heading,source).map(x=>x.id);const from=order.indexOf(id),to=from+offset;if(to<0||to>=order.length)return;[order[from],order[to]]=[order[to],order[from]];const saved=presetOrder();saved[heading]=order;try{projectStorage.setItem('oe-ux.preset-order',JSON.stringify(saved));}catch{}refreshPresets();document.querySelector('[data-preset-id="'+CSS.escape(id)+'"] .preset-reorder button')?.focus();}
  document.getElementById('preset-search-toggle').onclick=event=>{presetSearch.hidden=!presetSearch.hidden;event.currentTarget.setAttribute('aria-expanded',String(!presetSearch.hidden));if(!presetSearch.hidden)presetSearch.focus();else{presetSearch.value='';refreshPresets();}};
  presetSearch.oninput=refreshPresets;
  function refreshPresets(){
    const list=document.getElementById('pose-preset-list');list.replaceChildren();
    for(const [heading,source]of [['Samples',builtins()],['Saved actions',actionLibrary()]]){
      const ordered=orderPresets(heading,source),items=ordered.filter(x=>x.name.toLowerCase().includes(presetSearch.value.trim().toLowerCase()));
      const title=document.createElement('h3');title.textContent=heading;list.append(title);
      if(!items.length){const empty=document.createElement('p');empty.textContent=presetSearch.value?'No matching animations':robot?'Save an action in Keyframes to see it here.':'Loading robot…';list.append(empty);}
      for(const action of items){const card=document.createElement('article');card.className='pose-preset-card';card.dataset.presetId=action.id;const name=document.createElement('strong');name.textContent=action.name;const meta=document.createElement('span');meta.textContent=(action.end/fps).toFixed(1)+' s · '+(action.selectedTracks?.length??allTracks.length)+' parts';const buttons=document.createElement('div');
        for(const [text,play]of [['Load',false],['▶ Preview',true]]){const button=document.createElement('button');button.className='button';button.type='button';button.textContent=text;button.setAttribute('aria-label',text+' '+action.name);button.disabled=!robot||execution!=='preview';button.onclick=()=>{try{loadData(action,{libraryId:heading==='Saved actions'?action.id:''});refreshLibrary();if(play&&keys.length){runningFrame=0;frame=0;startPlayback();}}catch{get('action-status').textContent='Could not load preset';}};buttons.append(button);}const reorder=document.createElement('div');reorder.className='preset-reorder';for(const [icon,delta,label]of [['↑',-1,'earlier'],['↓',1,'later']]){const button=document.createElement('button');button.className='button';button.textContent=icon;button.title='Move '+action.name+' '+label;button.setAttribute('aria-label',button.title);button.disabled=ordered.indexOf(action)+delta<0||ordered.indexOf(action)+delta>=ordered.length;button.onclick=()=>movePreset(heading,action.id,delta);reorder.append(button);}card.append(name,meta,buttons,reorder);list.append(card);}
    }
  }
  document.getElementById('preset-stop').onclick=()=>{stopPlayback();stopRecording();};
  window.addEventListener('storage',event=>{if(event.key==='oe-ux.actions.v2'){refreshLibrary();refreshPresets();}});
  refreshPresets();
  function syncFields() {
    const write = (field, value) => {
      if (document.activeElement !== field || field.type !== 'number') field.value = value;
    };
    for (const [id, { field, range }] of jointFields) {
      const value = pose.joints[id] * Number(field.dataset.factor);
      write(field, Number(value.toFixed(2)));
      range.value = value;
    }
    write(get('x'), pose.x.toFixed(2));
    write(get('y'), pose.y.toFixed(2));
    write(get('heading'), (Math.atan2(Math.sin(pose.heading), Math.cos(pose.heading)) / radians).toFixed(1));
    write(get('frame'), frame);
    get('frame').max = end;
    write(get('time'), (frame / fps).toFixed(3));
    get('time').max = end / fps;
    write(get('end'), end);
    write(get('duration'), (end / fps).toFixed(3));
    get('playhead').style.left = get('ruler-head').style.left = 100 * frame / end + '%';
    get('scrub').textContent='▼ '+frame;get('scrub').style.transform=frame/end>.9?'translateX(-100%)':'';
    get('scrub').setAttribute('aria-valuenow',frame);get('scrub').setAttribute('aria-valuemax',end);get('scrub').setAttribute('aria-valuetext','Frame '+frame+' · '+(frame/fps).toFixed(2)+' seconds');
  }

  function apply() {
    if(execution!=='preview')return;
    const editing=active&&['animate','keyboard'].includes(modeField.value);
    if(!posePreview?.sync(pose,editing)){robot.apply(pose);posePreview?.setReference(pose);}
    syncFields();
  }

  function seek(at) {
    frame = clamp(Math.round(at), 0, end);
    runningFrame = frame;
    pose = poseAt(frame);
    apply();applyCamera();
  }

  function markerPosition(event) {
    const rect = lane.getBoundingClientRect();
    return clamp(Math.round((event.clientX - rect.left) / rect.width * end), 0, end);
  }

  cameraEditor=mountSequencerCameraEditor(panel,target=>{
    if(!robot)return;keyframeFocus=true;
    syncTracks();if(target==='camera'){setActive(false);stopPlayback();robot.sceneCamera?.edit();}
    else{robot.sceneCamera?.finish();if(target!=='robot'){document.dispatchEvent(new CustomEvent('oe-request-window',{detail:'input'}));modeField.value='animate';setMode();const choice=document.getElementById('pose-target');choice.value=target;choice.dispatchEvent(new Event('change'));setActive(true);}}
  });
  document.addEventListener('oe-robot-tool-active',()=>{if(cameraEditor.target==='camera')cameraEditor.select('robot');});
  for(const type of ['pointerdown','focusin'])document.getElementById('sequence-joints').addEventListener(type,()=>{if(cameraEditor.target==='camera')robot?.sceneCamera?.finish();});
  document.addEventListener('oe-pose-target',()=>{if(cameraEditor.target==='camera')robot?.sceneCamera?.finish();});
  document.getElementById('pose-target').addEventListener('change',()=>{if(cameraEditor.target==='camera')robot?.sceneCamera?.finish();});
  document.addEventListener('oe-robot-part-selected',()=>{if(!robot||execution!=='preview')return;keyframeFocus=true;cameraEditor.sync('robot');document.dispatchEvent(new CustomEvent('oe-request-window',{detail:'input'}));modeField.value='animate';setMode();setActive(true);});
  const toolbar=panel.querySelector('.action-toolbar');
  const share=document.createElement('button');share.type='button';share.className='button';share.textContent='Share';share.title='Create a read-only 3D playback link';share.onclick=()=>{try{if(!keys.length)throw Error('Add a keyframe or open a saved action first.');openActionShare(draft(),()=>{stopPlayback();stopRecording();setActive(false);}).catch(error=>get('action-status').textContent=error.message);}catch(error){get('action-status').textContent=error.message;}};toolbar.append(share);
  const more=document.createElement('details');more.className='action-more';const moreToggle=document.createElement('summary');moreToggle.className='button';moreToggle.textContent='⋯';moreToggle.title='More action tools';const moreMenu=document.createElement('div');moreMenu.className='action-more-panel';more.append(moreToggle,moreMenu);
  for(const id of ['save-as','export','import','delete-action'])moreMenu.append(get(id));
  moreMenu.append(get('time').closest('label'),get('end').closest('label'));
  const playback=document.createElement('div');playback.className='timeline-playback';playback.setAttribute('role','group');playback.setAttribute('aria-label','Timeline playback controls');
  playback.append(...panel.querySelector('.sequence-transport').children,get('frame').closest('label'),get('duration').closest('label'));
  lane.querySelector('.timeline-ruler').prepend(playback);toolbar.append(more);
  for(const type of ['focus','click'])get('frame').addEventListener(type,()=>get('frame').select());
  panel.querySelector('.sequence-transport').remove();panel.querySelector('.sequence-numbers').remove();
  const interpolation=document.createElement('select');interpolation.setAttribute('aria-label','Selected key interpolation');for(const [value,label]of [['','Interpolation…'],['smooth','Smooth'],['linear','Linear'],['constant','Hold']])interpolation.add(new Option(label,value));interpolation.onchange=()=>{if(!interpolation.value)return;const entries=selectionEntries();if(!entries.length)return;for(const {key}of entries)key.interpolation=interpolation.value;refreshKeys();save();paths?.schedule();};playback.append(interpolation);

  for(const [label,fn]of [['Previous key',()=>browse([...keys].reverse().find(k=>k.frame<frame)?.frame??0)],['Next key',()=>browse(keys.find(k=>k.frame>frame)?.frame??end)],['Go to end',()=>browse(end)]]){const button=document.createElement('button');button.className='button';button.type='button';button.textContent=label==='Previous key'?'‹':label==='Next key'?'›':'▶|';button.title=label;button.setAttribute('aria-label',label);button.onclick=fn;playback.append(button);}
  const speedLabel=document.createElement('label'),speed=document.createElement('select');speed.setAttribute('aria-label','Preview speed');for(const n of [.25,.5,1,1.5,2])speed.add(new Option(n+'×',n,false,n===1));speed.onchange=()=>previewSpeed=Number(speed.value);speedLabel.append('Speed',speed);playback.append(speedLabel);

  more.addEventListener('toggle',()=>{if(!more.open)return;const r=moreToggle.getBoundingClientRect();moreMenu.style.left=Math.max(8,Math.min(innerWidth-moreMenu.offsetWidth-8,r.left))+'px';moreMenu.style.top=Math.max(40,r.top-moreMenu.offsetHeight-4)+'px';});
  document.addEventListener('pointerdown',event=>{if(!more.contains(event.target))more.open=false;});
  const extras=document.createElement('div');extras.className='kf-extra-tools';const undoButton=document.createElement('button'),redoButton=document.createElement('button');undoButton.id='keyframe-undo';redoButton.id='keyframe-redo';undoButton.className=redoButton.className='button';undoButton.textContent='Undo';redoButton.textContent='Redo';undoButton.onclick=()=>restoreHistory(undo,redo);redoButton.onclick=()=>restoreHistory(redo,undo);extras.append(undoButton,redoButton);const editPose=document.createElement('button');editPose.className='button';editPose.textContent='Edit pose';editPose.onclick=()=>{if(!selected)return;document.dispatchEvent(new CustomEvent('oe-request-window',{detail:'input'}));seek(selected.frame);modeField.value='animate';setMode();setActive(true);};extras.append(editPose);
  const holdLabel=document.createElement('label'),hold=document.createElement('input');hold.type='number';hold.min=0;hold.max=600;hold.step=.1;hold.setAttribute('aria-label','Selected key hold seconds');holdLabel.append('Hold s',hold);extras.append(holdLabel);hold.onchange=()=>{if(!selected)return;selected.holdFrames=Math.max(0,Math.min(limit,Math.round((Number(hold.value)||0)*fps)));end=Math.max(end,selected.frame+selected.holdFrames);refreshKeys();save();};
  const moveLabel=document.createElement('label'),move=document.createElement('input');move.type='number';move.min=0;move.max=600;move.step=.1;move.setAttribute('aria-label','Selected key time in seconds');moveLabel.append('Time s',move);extras.append(moveLabel);move.onchange=()=>{if(!selected)return;const at=Math.min(limit,Math.max(0,Math.round(Number(move.value)*fps)));selected=retimeTrack(keys,selected,at,selectedTrack,robot.controls);multi.clear();addSelection(selected,selectedTrack);end=Math.max(end,at);seek(at);refreshKeys();save();};
  get('key-time').closest('label').after(extras);
  undoButton.title='Undo keyframe edit · Ctrl/Cmd+Z';redoButton.title='Redo keyframe edit · Ctrl/Cmd+Shift+Z';
  undoButton.setAttribute('aria-keyshortcuts','Control+Z Meta+Z');redoButton.setAttribute('aria-keyshortcuts','Control+Shift+Z Meta+Shift+Z');
  const robotTracks=get('robot-tracks');try{robotTracks.open=projectStorage.getItem('oe-ux.robot-track-open')!=='false';}catch{}robotTracks.addEventListener('toggle',()=>{try{projectStorage.setItem('oe-ux.robot-track-open',String(robotTracks.open));}catch{}});
  const trackLanes=new Map();
  let folds={};try{folds=JSON.parse(projectStorage.getItem('oe-ux.track-folds'))||{};}catch{}
  for(const [id,label]of tracks){const row=document.createElement('details');row.className='timeline-track';row.dataset.timelineTrack=id;row.open=folds[id]!==false;const summary=document.createElement('summary');summary.textContent=label;summary.title='Expand or collapse '+label;const channel=document.createElement('div');channel.className='track-lane';channel.setAttribute('aria-label',label+' keyframes');row.append(summary,channel);if(id==='camera')robotTracks.parentElement.insertBefore(row,robotTracks);else get('track-rows').append(row);trackLanes.set(id,channel);row.addEventListener('toggle',()=>{folds[id]=row.open;try{projectStorage.setItem('oe-ux.track-folds',JSON.stringify(folds));}catch{}});}
  function selectionEntries(){return multi.size?[...multi].map(([key,tracks])=>({key,tracks:[...tracks]})):selected?[{key:selected,tracks:selectedTrack?[selectedTrack]:channels(selected,allTracks)}]:[];}
  function addSelection(key,scope=null){const set=multi.get(key)||new Set();for(const t of scope?[scope]:channels(key,allTracks))set.add(t);multi.set(key,set);}
  function chooseKey(key,scope,event={}){
    if(event.shiftKey&&selectionAnchor!==null){for(const k of keys)if(k.frame>=Math.min(selectionAnchor,key.frame)&&k.frame<=Math.max(selectionAnchor,key.frame)&&(!scope||channels(k,allTracks).includes(scope)))addSelection(k,scope);}
    else if(event.ctrlKey||event.metaKey){if(!multi.size&&selected)addSelection(selected,selectedTrack);const set=multi.get(key),wanted=scope?[scope]:channels(key,allTracks);if(set&&wanted.every(t=>set.has(t))){for(const t of wanted)set.delete(t);if(!set.size)multi.delete(key);}else addSelection(key,scope);}
    else{multi.clear();addSelection(key,scope);selectionAnchor=key.frame;}
    selected=multi.has(key)?key:multi.keys().next().value;selectedTrack=multi.size===1&&multi.get(selected)?.size===1?[...multi.get(selected)][0]:null;
  }
  function selectPasted(entries){multi.clear();for(const e of entries)multi.set(e.key,new Set(e.tracks));selected=entries[0]?.key;selectedTrack=entries.length===1&&entries[0].tracks.length===1?entries[0].tracks[0]:null;selectionAnchor=selected?.frame??null;}
  function refreshKeys() {
    for(const key of multi.keys())if(!keys.includes(key))multi.delete(key);if(selected&&!keys.includes(selected))selected=undefined;
    for(const [id,lane]of trackLanes)lane.parentElement.hidden=!visibleTracks.includes(id);
    robotTracks.hidden=!bodyTracks.some(id=>visibleTracks.includes(id));
    hold.disabled=move.disabled=!selected||multi.size>1;hold.value=selected?((selected.holdFrames||0)/fps).toFixed(2):'0';move.value=selected?(selected.frame/fps).toFixed(2):'0';
    get('ticks').replaceChildren(...Array.from({ length: 5 }, (_, index) => {
      const tick = document.createElement('span');
      tick.textContent = Math.round(index * end / 4);
      return tick;
    }));
    function makeMarker(key,scope=null) {
      const marker = document.createElement('button');
      marker.type = 'button';
      const mask=multi.get(key),marked=mask&&(scope?mask.has(scope):channels(key,allTracks).every(t=>mask.has(t)));
      marker.className = 'sequence-key'+(marked?' multi-selected':'');marker.dataset.frame=key.frame;marker.dataset.track=scope||'';marker.dataset.sfxControl='true';
      marker.style.left = 100 * key.frame / end + '%';
      marker.setAttribute('aria-label',(scope?tracks.find(t=>t[0]===scope)[1]+' ':'')+'Keyframe at frame ' + key.frame);
      marker.setAttribute('aria-pressed', String(Boolean(marked)||key===selected&&scope===selectedTrack));
      marker.title = 'Frame ' + key.frame + ' · ' + (key.frame / fps).toFixed(2) + ' s · '+(key.tracks??allTracks).map(id=>tracks.find(t=>t[0]===id)?.[1]).join(', ');
      marker.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.stopPropagation();sfx.play('key');
        stopPlayback();
        if (duplicatePending) {
          placeDuplicate(key.frame);
          return;
        }
        if(event.shiftKey||event.ctrlKey||event.metaKey){chooseKey(key,scope,event);refreshKeys();return;}
        if(!multi.has(key)||scope&&!multi.get(key).has(scope))chooseKey(key,scope);else if(multi.size<=1)chooseKey(key,scope);
        marker.setPointerCapture(event.pointerId);
        selected = key;selectedTrack=scope;
        marker.setAttribute('aria-pressed', 'true');
        const start = event.clientX;
        const move = next => {
          if (Math.abs(next.clientX - start) > 3) marker.style.left = 100 * markerPosition(next) / end + '%';
        };
        marker.addEventListener('pointermove', move);
        marker.addEventListener('pointerup', next => {
          marker.removeEventListener('pointermove', move);
          const target = Math.abs(next.clientX - start) > 3 ? markerPosition(next) : key.frame;
          if(multi.size>1){const delta=target-key.frame;if(delta){try{const entries=selectionEntries(),clip=copyKeyframeGroup(entries,allTracks),start=Math.min(...entries.map(e=>e.key.frame))+delta;const moved=pasteKeyframeGroup(deleteKeyframeGroup(keys,entries,allTracks),clip,start,robot.controls,allTracks,limit);keys=moved.keys;selectPasted(moved.pasted);end=Math.max(end,...keys.map(k=>k.frame+(k.holdFrames||0)));}catch(error){get('action-status').textContent=error.message;}}}
          else{selected=retimeTrack(keys,key,target,scope,robot.controls);multi.clear();addSelection(selected,scope);}
          seek(selected.frame);
          refreshKeys();
          save();
        }, { once: true });
        marker.addEventListener('pointercancel', () => {
          marker.removeEventListener('pointermove', move);
          refreshKeys();
        }, { once: true });
      });
      marker.addEventListener('click', event => {
        if (event.detail !== 0) return;sfx.play('key');
        if (duplicatePending) placeDuplicate(key.frame);
        else {
          stopPlayback();
          chooseKey(key,scope,event);
          seek(key.frame);
          refreshKeys();
        }
      });
      return marker;
    }
    keyTrack.replaceChildren(...keys.map(key=>makeMarker(key)));
    for(const [scope,target]of trackLanes){target.replaceChildren(...keys.filter(key=>(key.tracks??allTracks).includes(scope)).map(key=>makeMarker(key,scope)));}
    paths?.schedule();
    get('copy').disabled=!selected;
    get('paste').disabled=!clipboard;
    get('key-time').disabled=!selected||multi.size>1;
    get('key-time').max=end;
    get('key-time').value=selected?.frame??'';
    get('duplicate').disabled = !selected||multi.size>1;
    get('delete').disabled = !selected;
    get('key-status').textContent = duplicatePending ? 'Click an empty frame to place the copy' : (multi.size>1?multi.size+' selected · ':'')+keys.length + (keys.length === 1 ? ' keyframe' : ' keyframes');
  }

  function updateTransport() {
    document.getElementById('preset-stop').hidden=!playing&&!recording;
    get('play').textContent = playing ? 'Ⅱ Pause' : '▶ Play';
    get('play').title=playing?(approach?'Pause approach and playback':'Pause playback'):'Play action';
    get('play').setAttribute('aria-pressed', String(playing));
    get('record').setAttribute('aria-pressed', String(recording));
  }

  function startPlayback(){
    if(!robot||!keys.length)return;setActive(false);held.clear();
    try{const target=poseAt(frame);approach=keys.some(k=>(k.tracks??allTracks).some(id=>id!=='camera'))?prepareApproach(pose,target,robot.factory):null;runningFrame=frame;playing=true;get('action-status').textContent=approach?'Navigating to action start…':'Playing camera animation';updateTransport();}
    catch(error){approach=null;playing=false;get('action-status').textContent=error.message;updateTransport();}
  }

  function stopPlayback() {
    playing = false;approach=null;
    updateTransport();
  }

  function stopRecording() {
    if (!recording) return;
    recording = false;
    multi.clear();selected = upsert(frame, capturePose());selectedTrack=null;
    refreshKeys();
    save();
    updateTransport();
  }

  function insert(feedback=true) {
    if(feedback){keyframeFocus=true;sfx.play('key');}
    if (!robot) return;
    stopPlayback();
    const chosen=captureTargetTracks(cameraEditor.target,selectedTracks);
    multi.clear();selected = upsert(frame, capturePose(),chosen);selectedTrack=cameraEditor.target==='camera'?'camera':null;
    if(selectedTrack){if(!selectedTracks.includes('camera'))selectedTracks.push('camera');if(!visibleTracks.includes('camera'))visibleTracks.push('camera');syncTracks();}
    refreshKeys();
    save();
  }

  function placeDuplicate(target) {
    if (!selected || keys.some(key => key.frame === target)) return;
    const copy = structuredClone(selected);if(selectedTrack)copy.tracks=[selectedTrack];
    duplicatePending = false;
    selected = upsert(target, copy.pose,copy.tracks??allTracks);selectPasted([{key:selected,tracks:copy.tracks??allTracks}]);
    seek(target);
    refreshKeys();
    save();
  }

  function changeEnd(value) {
    const lastKey = keys.at(-1)?.frame ?? 0;
    end = clamp(Math.round(value), Math.max(1, lastKey), limit);
    seek(frame);
    refreshKeys();
    save();
  }

  function changePose() {
    stopPlayback();
    apply();
    if (recording) insert(false);
  }

  function drive(dt) {
    if (!held.size) return;
    const forward = Number(held.has('w')) - Number(held.has('s'));
    const sideways = Number(held.has('q')) - Number(held.has('e'));
    const turn = Number(held.has('a')) - Number(held.has('d'));
    pose=stepBase(pose,{forward,left:sideways,turnLeft:turn},dt,robot.factory.bounds);
    apply();
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = lastTime ? Math.min(.05, (now - lastTime) / 1000) : 0;
    lastTime = now;
    if (!robot || !visible() || execution!=='preview') return;
    if(playing&&approach){const step=advanceApproach(approach,pose,dt);pose=step.pose;apply();if(step.arrived){approach=null;get('action-status').textContent='At start · playing';}return;}
    if (playing) {
      runningFrame += dt * fps * previewSpeed;
      if (runningFrame >= end) {
        if (get('loop').checked) runningFrame %= end;
        else { runningFrame = end; stopPlayback(); }
      }
      frame = Math.round(runningFrame);
      pose = poseAt(runningFrame);
      apply();applyCamera();
    } else {
      if(active && inputVisible()) {
        if(!controlsUI?.tick(dt,held)){deviceTick(dt);if(modeField.value==='waypoint')waypoint?.tick(dt);drive(dt);}

      }
      if (recording) {
        runningFrame = Math.min(end, runningFrame + dt * fps);
        const next = Math.floor(runningFrame);
        if (next !== frame) {
          frame = next;
          syncFields();
          if (held.size && frame % 3 === 0) {
            upsert(frame, capturePose());
            refreshKeys();
            save();
          }
        }
        if (frame >= end) stopRecording();
      }
    }
  }

  function bindNumber(id, action) {
    get(id).addEventListener('input', event => {
      if (!robot) return;
      if (Number.isFinite(event.target.valueAsNumber)) action(event.target.valueAsNumber);
    });
    get(id).addEventListener('blur', syncFields);
  }
  for (const [id, scale] of [['frame', 1], ['time', fps]]) bindNumber(id, value => {
    stopPlayback();
    stopRecording();
    seek(value * scale);
  });
  bindNumber('end', changeEnd);
  bindNumber('duration', value => changeEnd(value * fps));
  for (const coordinate of ['x', 'y', 'heading']) bindNumber(coordinate, value => {
    if(!active&&['animate','keyboard'].includes(modeField.value))setActive(true);
    pose[coordinate] = coordinate === 'heading' ? clamp(value, -180, 180) * radians : clamp(value,...robot.factory.bounds[coordinate]);
    changePose();
  });

  function browse(value) {
    stopPlayback();
    stopRecording();
    seek(value);
  }
  get('start').addEventListener('click', () => browse(0));
  get('play').addEventListener('click', () => {
    if (playing) { stopPlayback(); return; }
    if (!keys.length) return;
    stopRecording();
    held.clear();
    if(frame>=end)frame=0;
    startPlayback();
  });
  get('record').addEventListener('click', () => {
    if (recording) { stopRecording(); return; }
    stopPlayback();
    if (frame >= end) seek(0);
    runningFrame = frame;
    recording = true;
    insert(false);
    updateTransport();
  });
  get('insert').dataset.sfxControl='true';get('insert').addEventListener('click', insert);
  get('duplicate').addEventListener('click', () => {
    if (!selected) return;
    duplicatePending = !duplicatePending;
    refreshKeys();
    lane.focus();
  });
  get('delete').addEventListener('click', () => {
    keys=deleteKeyframeGroup(keys,selectionEntries(),allTracks);multi.clear();
    selected = undefined;
    duplicatePending = false;
    refreshKeys();
    save();
  });
  get('copy').onclick=()=>{clipboard=copyKeyframeGroup(selectionEntries(),allTracks);if(!clipboard.length)clipboard=undefined;refreshKeys();};
  for(const [id,keys,label]of [['copy','Control+C Meta+C','Copy keyframe · Ctrl/Cmd+C'],['paste','Control+V Meta+V','Paste keyframe · Ctrl/Cmd+V'],['delete','Delete Backspace','Delete keyframe · Delete/Backspace']]){get(id).setAttribute('aria-keyshortcuts',keys);get(id).title=label;}
  get('paste').onclick=()=>{if(!clipboard)return;try{const result=pasteKeyframeGroup(keys,clipboard,frame,robot.controls,allTracks,limit);keys=result.keys;selectPasted(result.pasted);end=Math.max(end,...keys.map(k=>k.frame+(k.holdFrames||0)));seek(frame);refreshKeys();save();}catch(error){get('action-status').textContent=error.message;}};
  bindNumber('key-time',value=>{if(!selected)return;const target=clamp(Math.round(value),0,end);selected=retimeTrack(keys,selected,target,selectedTrack,robot.controls);multi.clear();addSelection(selected,selectedTrack);seek(selected.frame);refreshKeys();save();});
  name.addEventListener('input', save);
  function resetRobot(part){if(!robot||execution!=='preview')return;setActive(false);stopPlayback();stopRecording();if(part==='body')pose.joints=structuredClone(home.joints);else if(part==='map'){pose.x=home.x;pose.y=home.y;pose.heading=home.heading;}else pose=structuredClone(home);changePose();}
  get('home').onclick=()=>resetRobot('all');document.getElementById('reset-body').onclick=()=>resetRobot('body');document.getElementById('reset-map').onclick=()=>resetRobot('map');
  const scrub=get('scrub'),timelineScroll=lane.closest('.timeline-scroll');timelineScroll.title='S: scale selected timing · Drag empty track space to select keys · Shift-click selects a range · Ctrl/Cmd-click toggles · Drag the ruler to scrub';
  scrub.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();stopPlayback();stopRecording();scrub.setPointerCapture(event.pointerId);});
  scrub.addEventListener('pointermove',event=>{if(scrub.hasPointerCapture(event.pointerId))seek(markerPosition(event));});
  scrub.addEventListener('pointerup',event=>{if(scrub.hasPointerCapture(event.pointerId))scrub.releasePointerCapture(event.pointerId);});
  scrub.addEventListener('keydown',event=>{if(['Home','End','ArrowLeft','ArrowRight'].includes(event.key)){browse(event.key==='Home'?0:event.key==='End'?end:frame+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?10:1));event.preventDefault();event.stopPropagation();}});
  let boxGesture;
  const finishBox=cancel=>{if(!boxGesture)return;const g=boxGesture;if(cancel){multi.clear();for(const [k,v]of g.before)multi.set(k,new Set(v));selected=g.selected;selectedTrack=g.selectedTrack;}g.box?.remove();boxGesture=null;refreshKeys();};
  timelineScroll.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.target.closest('button,input,summary,.timeline-playback'))return;
    if(event.clientX<lane.getBoundingClientRect().left)return;
    if(duplicatePending){placeDuplicate(markerPosition(event));return;}
    const scrub=Boolean(event.target.closest('.timeline-ruler'));boxGesture={id:event.pointerId,x:event.clientX,y:event.clientY,scrub,selected,selectedTrack,before:new Map(selectionEntries().map(e=>[e.key,new Set(e.tracks)])),additive:event.shiftKey||event.ctrlKey||event.metaKey};
    if(scrub)browse(markerPosition(event));timelineScroll.setPointerCapture(event.pointerId);event.preventDefault();
  });
  timelineScroll.addEventListener('pointermove',event=>{
    const g=boxGesture;if(!g||g.id!==event.pointerId)return;if(g.scrub){seek(markerPosition(event));return;}
    if(!g.box&&Math.hypot(event.clientX-g.x,event.clientY-g.y)<4)return;
    if(!g.box){g.box=document.createElement('div');g.box.className='keyframe-selection-box';g.box.setAttribute('aria-hidden','true');document.body.append(g.box);}
    const r={left:Math.min(g.x,event.clientX),right:Math.max(g.x,event.clientX),top:Math.min(g.y,event.clientY),bottom:Math.max(g.y,event.clientY)};Object.assign(g.box.style,{left:r.left+'px',top:r.top+'px',width:r.right-r.left+'px',height:r.bottom-r.top+'px'});
    const viewport=timelineScroll.getBoundingClientRect();if(event.clientY<viewport.top+20)timelineScroll.scrollTop-=12;else if(event.clientY>viewport.bottom-20)timelineScroll.scrollTop+=12;
    multi.clear();if(g.additive)for(const [k,v]of g.before)multi.set(k,new Set(v));
    for(const marker of lane.querySelectorAll('.sequence-key')){const rect=marker.getBoundingClientRect();if(!intersectsSelection(r,rect)||!intersectsSelection(viewport,rect))continue;const key=keys.find(k=>k.frame===Number(marker.dataset.frame));if(key)addSelection(key,marker.dataset.track||null);}
    selected=multi.keys().next().value;selectedTrack=null;refreshKeys();
  });
  timelineScroll.addEventListener('pointerup',event=>{const g=boxGesture;if(!g||g.id!==event.pointerId)return;if(!g.box&&!g.scrub)browse(markerPosition(event));finishBox(false);if(timelineScroll.hasPointerCapture(event.pointerId))timelineScroll.releasePointerCapture(event.pointerId);});
  timelineScroll.addEventListener('pointercancel',event=>{if(boxGesture?.id===event.pointerId)finishBox(true);});
  timelineScroll.addEventListener('lostpointercapture',event=>{if(boxGesture?.id===event.pointerId)finishBox(true);});
  let timingScale=null,lastPointerX=null;
  function finishTimingScale(cancel=false){
    const gesture=timingScale;if(!gesture)return;timingScale=null;document.body.classList.remove('sequence-time-scaling');
    if(cancel){keys=gesture.keys;end=gesture.end;frame=gesture.frame;selectPasted(gesture.entries);}
    syncFields();refreshKeys();get('action-status').textContent=cancel?'':gesture.changed?'Timing scaled '+gesture.factor.toFixed(2)+'×':'';
    if(!cancel&&gesture.changed){save();sfx.play('key');}keyframeFocus=true;
  }
  document.addEventListener('pointermove',event=>{
    if(!timingScale){lastPointerX=event.clientX;return;}
    event.preventDefault();event.stopImmediatePropagation();const gesture=timingScale;if(gesture.x===null)gesture.x=event.clientX;
    try{
      let factor=Math.exp((event.clientX-gesture.x)/200);
      factor=Math.min(factor,(gesture.end-gesture.anchor)/Math.max(1,...gesture.entries.map(e=>e.key.frame-gesture.anchor+(e.key.holdFrames||0))));
      const result=scaleKeyframeGroup(gesture.keys,gesture.entries,factor,robot.controls,allTracks,gesture.end);
      keys=result.keys;selectPasted(result.pasted);gesture.factor=result.factor;gesture.changed=JSON.stringify(keys)!==JSON.stringify(gesture.keys);
      end=gesture.end;
      frame=clamp(gesture.frame,0,end);
      syncFields();refreshKeys();get('action-status').textContent='Scale '+result.factor.toFixed(2)+'× · click / Enter to apply · Esc to cancel';
    }catch(error){get('action-status').textContent=error.message;}
  },{capture:true,passive:false});
  document.addEventListener('pointerdown',event=>{lastPointerX=event.clientX;if(!timingScale)return;if(timingScale.x===null)timingScale.x=event.clientX;event.preventDefault();event.stopImmediatePropagation();if(event.button!==0)finishTimingScale(true);},true);
  document.addEventListener('pointerup',event=>{if(!timingScale)return;event.preventDefault();event.stopImmediatePropagation();finishTimingScale(event.button!==0);},true);
  document.addEventListener('pointercancel',()=>finishTimingScale(true),true);
  document.addEventListener('keydown',event=>{
    if(timingScale){event.preventDefault();event.stopImmediatePropagation();if(event.key==='Escape')finishTimingScale(true);else if(event.key==='Enter')finishTimingScale();return;}
    if(event.key.toLowerCase()!=='s'||event.repeat||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||execution!=='preview'||!robot||!keyframeFocus||!panel.closest('#workspace')||event.target.closest('input,select,textarea,[contenteditable]')||document.querySelector('dialog[open]'))return;
    const entries=selectionEntries();if(!entries.length)return;
    event.preventDefault();event.stopImmediatePropagation();stopPlayback();stopRecording();setActive(false);
    const anchor=Math.min(...entries.map(e=>e.key.frame));
    timingScale={keys,end,frame,entries,anchor,x:lastPointerX,factor:1,changed:false,entire:entries.length===keys.length&&entries.every(e=>channels(e.key,allTracks).every(t=>e.tracks.includes(t)))};
    document.body.classList.add('sequence-time-scaling');get('action-status').textContent='Scale 1.00× · move right to slow / left to speed up · click / Enter to apply · Esc to cancel';
  },true);
  window.addEventListener('blur',()=>finishTimingScale(true));document.addEventListener('visibilitychange',()=>{if(document.hidden)finishTimingScale(true);});
  // Keep wheel and trackpad gestures native: scroll rows, never change time.
  // Blur focused numeric inputs before their wheel default can increment a value.
  panel.addEventListener('wheel', event => {
    const field = event.target.closest('input[type="number"]');
    if (field && document.activeElement === field) field.blur();
  }, { capture: true, passive: true });

  for (const button of inputPanel.querySelectorAll('[data-drive]')) {
    const key = button.dataset.drive;
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      if(!active||!inputVisible())return;
      stopPlayback();
      held.add(key);
      padDriving=true;button.setPointerCapture(event.pointerId);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(event, () => {held.delete(key);padDriving=false;});
    }
    button.addEventListener('click', event => {
      if (event.detail !== 0 || !active) return;
      stopPlayback();
      held.add(key);
      drive(.15);
      held.delete(key);
    });
  }
  document.addEventListener('keydown',event=>{
    const typing=event.target.closest('input,select,textarea,[contenteditable]');
    if(event.key===' '&&!typing&&(active||playing||recording)){event.preventDefault();event.stopImmediatePropagation();setActive(false);stopPlayback();stopRecording();return;}
    if(!active||modeField.value!=='keyboard'||execution!=='preview'||panel.contains(event.target)||typing||event.ctrlKey||event.metaKey||event.altKey||document.querySelector('dialog[open]'))return;
    const key=event.key.toLowerCase();
    if([...driveKeys,'f','v','shift'].includes(key)){event.preventDefault();event.stopImmediatePropagation();stopPlayback();if(!held.size)posing?.beginKeyboard();held.add(key);return;}
    if(key==='r'||key==='t'){event.preventDefault();event.stopImmediatePropagation();posing?.setMode(key==='t'?'translate':posing.mode==='rotate'?'translate':'rotate');return;}
  },true);
  document.addEventListener('keydown',event=>{
    if(event.key.toLowerCase()!=='a'||event.altKey||event.isComposing||event.target.closest('input,select,textarea,[contenteditable]')||!panel.contains(event.target)||execution!=='preview'||document.querySelector('dialog[open]'))return;
    event.preventDefault();event.stopImmediatePropagation();multi.clear();for(const key of keys)addSelection(key);selected=keys[0];selectedTrack=null;selectionAnchor=selected?.frame??null;refreshKeys();keyframeFocus=true;
  },true);
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key==='Enter'&&active&&execution==='preview'&&!event.target.closest('input,textarea,select,[contenteditable]')&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('pose-transforming')){event.preventDefault();event.stopImmediatePropagation();robot.apply(pose);posePreview?.setReference(pose);apply();}},true);
  const shortcutContext=event=>({active:keyframeFocus||panel.contains(event.target),ready:execution==='preview'&&Boolean(robot)&&Boolean(panel.closest('#workspace')),editing:Boolean(event.target.closest('input,select,textarea,[contenteditable]')),blocked:Boolean(document.querySelector('dialog[open]')||event.target.closest('[role=dialog],[role=listbox],[role=radiogroup]')),enabled:id=>!get(id).disabled});
  // Capture before pane handlers consume input; keep text entry and modal work native.
  document.addEventListener('keydown',event=>{
    const target=event.target;
    if(!keyframeInsertShortcut(event,{ready:execution==='preview'&&Boolean(robot),blocked:Boolean(document.querySelector('dialog[open]')||target.closest('[role=dialog],[role=listbox]')),tag:target.tagName??'',type:target.type??'',editable:Boolean(target.isContentEditable)}))return;
    event.preventDefault();event.stopImmediatePropagation();
    // Commit numeric fields that apply on change before sampling the new pose/frame.
    if(target.matches('input[type=number]'))target.dispatchEvent(new Event('change',{bubbles:true}));
    insert();
  },true);
  // Capture history before the document-level workspace-layout undo handler.
  // Timeline markers are rebuilt after edits and can leave focus on the body.
  document.addEventListener('keydown',event=>{
    const command=keyframeShortcut(event,shortcutContext(event));
    if(command!=='undo'&&command!=='redo')return;
    event.preventDefault();event.stopImmediatePropagation();
    (command==='undo'?undoButton:redoButton).click();
  },true);
  // Native browser/OS Edit > Copy/Paste follows the same editor ownership rules.
  for(const type of ['copy','paste'])document.addEventListener(type,event=>{
    const command=keyframeShortcut({key:type==='copy'?'c':'v',ctrlKey:true,defaultPrevented:event.defaultPrevented},shortcutContext(event));
    if(!command)return;event.preventDefault();event.stopPropagation();get(command).click();
    if(command==='copy')event.clipboardData?.setData('text/plain',JSON.stringify({type:'osmos-keyframes',version:1,keys:clipboard}));
  });
  window.addEventListener('keydown', event => {
    const command=keyframeShortcut(event,shortcutContext(event));
    if(command){event.preventDefault();event.stopImmediatePropagation();get(command).click();return;}
    if(event.defaultPrevented)return;
    if (event.target.closest('.behavior-editor')||execution!=='preview'||!robot || !visible() || (event.target.closest('input, select, textarea, [contenteditable], dialog, [role=dialog], [role=listbox], [role=radiogroup]')||document.querySelector('dialog[open]'))) return;
    if(event.ctrlKey||event.metaKey)return;
    if(event.altKey && /^[1-8]$/.test(event.key)){modeField.selectedIndex=Number(event.key)-1;setMode();event.preventDefault();return;}
    if(event.altKey)return;
    if(event.key==='Tab'&&active&&inputVisible()){controlsUI?.next();event.preventDefault();return;}
    if(event.key===' '){setActive(false);stopPlayback();stopRecording();event.preventDefault();return;}
    if(event.key==='0'&&active&&inputVisible()){controlsUI?.recenter();event.preventDefault();return;}
    if(/^[1-4]$/.test(event.key)&&inputVisible()){controlsUI?.select(['base','left','right','upper'][Number(event.key)-1]);event.preventDefault();return;}
    if(event.key.toLowerCase()==='o'){if(event.repeat)return;if(inputVisible())setActive(!active);event.preventDefault();return;}
    if(event.key==='Escape'){setActive(false);}
    if(['animate','keyboard','gamepad','display'].includes(modeField.value)&&active&&['t','r'].includes(event.key.toLowerCase())){posing?.setMode(event.key.toLowerCase()==='t'?'translate':'rotate');event.preventDefault();return;}
    const key = event.key.toLowerCase();
    if (active && inputVisible() && modeField.value==='keyboard' && (driveKeys.has(key)||['f','v','shift'].includes(key))) {
      stopPlayback();
      if(!held.size)posing?.beginKeyboard();held.add(key);
    } else if (key === 'd' && event.shiftKey) get('duplicate').click();
    else if (event.key === 'Escape' && duplicatePending) {
      duplicatePending = false;
      refreshKeys();
    } else if (lane.contains(event.target) && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      browse(frame + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 10 : 1));
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', event => {held.delete(event.key.toLowerCase());if(!held.size)posing?.endKeyboard();});
  window.addEventListener('blur', () => setActive(false));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setActive(false);});

  const help=document.getElementById('input-help'),deviceStatus=document.getElementById('device-status'),connect=document.getElementById('device-connect');
  let hid, xr, xrFrame, xrReference, xrOrigin;
  let spaceAxes=[0,0,0,0,0,0];let lastHid=0;
  const tips={waypoint:'Pick a floor goal in 3D or enter X/Z. Plan, navigate, pause or cancel a preview route.',animate:'Select a hand, elbow, torso, neck or base bone in 3D. 1: Base · 2: Left hand · 3: Right hand · 4: Torso + head · G: move · R: rotate · X/Y/Z: axis · type mm/° · Enter: confirm · Esc: cancel · I: key pose · Ctrl/Cmd+S: save pose · Ctrl/Cmd+Enter: apply preview.',keyboard:'1: Base · 2: Left hand · 3: Right hand · 4: Torso + head. T: translate · R: rotate. W/S: forward/back, A/D: left/right, Q/E: up/down · F/V: close/open gripper · Shift: faster · Tab: next target · Space: stop. Base in Move: W/S drive, A/D turn, Q/E strafe. Release to stop.',mouse:'Hold and drag the pad to drive. Horizontal: turn · vertical: forward/back.',space:'Connect a Space Mouse through WebHID. Translation drives the base; twist turns it.',gamepad:'Connect a gamepad and press a button. Left stick drives; right stick turns. Hold A as the enable button.',vr:'Connect a WebXR headset. Hold a controller trigger to drive from controller displacement.'};
  function setActive(value){active=Boolean(value&&robot&&inputVisible()&&execution==='preview');held.clear();spaceAxes.fill(0);if(active)document.dispatchEvent(new Event('oe-robot-tool-active'));if(!active)stopRecording();teleopButton.textContent=active?'Stop · O':'Start · O';teleopButton.setAttribute('aria-pressed',String(active));posing?.setEnabled(active&&['animate','keyboard','gamepad','display'].includes(modeField.value));waypoint?.setEnabled(active&&modeField.value==='waypoint');if(robot&&posePreview)apply();}
  function setMode(){setActive(false);const mode=modeField.value;document.getElementById('waypoint-controls').hidden=mode!=='waypoint';help.textContent='?';help.title=tips[mode]+' Alt+1–8: switch mode.';help.setAttribute('aria-label','Input shortcuts: '+help.title);document.getElementById('animate-controls').hidden=!['animate','keyboard'].includes(mode);connect.hidden=!['space','vr'].includes(mode);connect.textContent=mode==='space'?'Connect Space Mouse':'Connect VR headset';deviceStatus.textContent=mode==='gamepad'?'Waiting for gamepad':mode==='space'?(navigator.hid?'Device disconnected':'WebHID unavailable in this browser'):mode==='vr'?(navigator.xr?'Headset disconnected':'WebXR unavailable in this browser'):'';mousePad.hidden=mode!=='mouse';}
  const mousePad=document.createElement('div');mousePad.className='teleop-pad';mousePad.textContent='Drag to drive';mousePad.tabIndex=0;inputPanel.querySelector('.input-mode-bar').append(help);mousePad.setAttribute('aria-label','Mouse drive pad');help.after(mousePad);
  let mouseStart;mousePad.addEventListener('pointerdown',event=>{if(!active)return;mouseStart=[event.clientX,event.clientY];mousePad.setPointerCapture(event.pointerId);});
  mousePad.addEventListener('pointermove',event=>{if(!mouseStart||!active)return;held.clear();const dx=event.clientX-mouseStart[0],dy=event.clientY-mouseStart[1];if(Math.abs(dx)>12)held.add(dx>0?'d':'a');if(Math.abs(dy)>12)held.add(dy>0?'s':'w');});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])mousePad.addEventListener(name,()=>{mouseStart=undefined;held.clear();});
  modeField.onchange=setMode;teleopButton.onclick=()=>setActive(!active);
  connect.onclick=async()=>{
    setActive(false);
    try{
      if(modeField.value==='space'){
        if(!navigator.hid)throw Error('WebHID is unavailable. Use a supported desktop Chromium browser.');
        const devices=await navigator.hid.requestDevice({filters:[{vendorId:0x256f},{vendorId:0x046d,usagePage:1,usage:8}]});if(!devices.length)return;
        hid=devices[0];if(!hid.opened)await hid.open();
        hid.addEventListener('inputreport',event=>{const d=event.data;const offset=event.reportId===2?3:0;if([1,2].includes(event.reportId)&&d.byteLength>=6){for(let i=0;i<3;i++)spaceAxes[offset+i]=d.getInt16(i*2,true)/350;if(d.byteLength>=12)for(let i=0;i<3;i++)spaceAxes[3+i]=d.getInt16(6+i*2,true)/350;lastHid=performance.now();}});
        deviceStatus.textContent=hid.productName+' connected · mapping unverified on hardware';
      }else{
        if(!navigator.xr||!await navigator.xr.isSessionSupported('immersive-vr'))throw Error('No compatible WebXR headset available.');
        xr=await navigator.xr.requestSession('immersive-vr');xrReference=await xr.requestReferenceSpace('local');xrOrigin=undefined;
        const read=(time,frame)=>{xrFrame=frame;const source=[...xr.inputSources].find(s=>s.gamepad?.buttons[0]?.pressed);if(active&&source){const p=frame.getPose(source.gripSpace||source.targetRaySpace,xrReference);if(p){const v=p.transform.position;xrOrigin??={x:v.x,z:v.z};spaceAxes=[(v.x-xrOrigin.x)*3,0,(v.z-xrOrigin.z)*3,0,0,0];lastHid=performance.now();}}else{xrOrigin=undefined;spaceAxes.fill(0);}xr.requestAnimationFrame(read);};xr.requestAnimationFrame(read);
        xr.addEventListener('end',()=>{xr=undefined;setActive(false);deviceStatus.textContent='Headset disconnected';});deviceStatus.textContent='WebXR connected · hold trigger';
      }
    }catch(error){deviceStatus.textContent=error.message;}
  };
  navigator.hid?.addEventListener('disconnect',event=>{if(event.device===hid){hid=undefined;setActive(false);deviceStatus.textContent='Space Mouse disconnected';}});
  function deviceTick(dt){
    const mode=modeField.value;
    if(mode==='gamepad'){
      const pad=[...(navigator.getGamepads?.()||[])].find(Boolean);deviceStatus.textContent=pad?pad.id+' · hold A to enable':'Waiting for gamepad';held.clear();if(!pad?.buttons[0]?.pressed)return;
      const dead=v=>Math.abs(v||0)>.15?v:0;
      pose=stepBase(pose,{forward:-dead(pad.axes[1]),left:-dead(pad.axes[0]),turnLeft:-dead(pad.axes[2])},dt*.8,robot.factory.bounds);changeDevicePose();
    }else if(['space','vr'].includes(mode)&&performance.now()-lastHid<180){
      pose=stepBase(pose,{forward:-spaceAxes[2],left:-spaceAxes[0],turnLeft:-spaceAxes[4]},dt*.8,robot.factory.bounds);changeDevicePose();
    }
  }
  function changeDevicePose(){stopPlayback();apply();if(recording&&frame%3===0){upsert(frame,capturePose());refreshKeys();save();}}
  setMode();
  function buildJoints(controls) {
    const groups = new Map();
    for (const control of controls) {
      let group = groups.get(control.group);
      if (!group) {
        group = document.createElement('details');
        group.dataset.orderId=control.group;
        group.open = control.group === 'Right arm';
        const title = document.createElement('summary');
        title.textContent = control.group;
        const units=document.createElement('small');units.className='joint-units';units.textContent=[...new Set(controls.filter(c=>c.group===control.group).map(c=>c.type==='prismatic'?'mm':'°'))].join(' / ');title.append(units);
        group.append(title);
        get('joints').append(group);
        groups.set(control.group, group);
      }
      const label = document.createElement('label');
      label.className = 'sequence-joint';
      const suffix = control.type === 'prismatic' ? 'mm' : '°';
      const caption=document.createElement('span');caption.textContent=control.label;label.append(caption);
      const value = document.createElement('input');
      value.type = 'number';
      value.setAttribute('aria-label',control.group+' '+control.label+' ('+suffix+')');
      value.title=control.label+' · '+suffix;
      const scale = control.type === 'prismatic' ? 1000 : 1 / radians;
      value.dataset.factor = scale;
      value.min = control.limits[0] * scale;
      value.max = control.limits[1] * scale;
      value.step = .1;
      value.addEventListener('input', () => {
        if (Number.isFinite(value.valueAsNumber)) {
          if(!active&&['animate','keyboard'].includes(modeField.value))setActive(true);
          pose.joints[control.id] = clamp(value.valueAsNumber / scale, ...control.limits);
          changePose();
        }
      });
      value.addEventListener('blur', syncFields);
      const range = document.createElement('input');
      range.type = 'range';
      range.min = value.min;
      range.max = value.max;
      range.step = .1;
      range.setAttribute('aria-label', control.group + ' ' + control.label);
      range.addEventListener('input', () => {
        if(!active&&['animate','keyboard'].includes(modeField.value))setActive(true);
        pose.joints[control.id] = clamp(range.valueAsNumber / scale, ...control.limits);
        changePose();
      });
      const row = document.createElement('div');
      row.className = 'sequence-joint-row';
      label.append(value);
      row.append(label, range);
      row.dataset.orderId=control.id;
      group.append(row);
      jointFields.set(control.id, { field: value, range });
    }
  }
  requestAnimationFrame(tick);
  return {
    keyCamera(){keyframeFocus=true;sfx.play('key');if(!robot?.sceneCamera||execution!=='preview'){get('action-status').textContent='Switch to Simulation and wait for the scene to load.';return;}setActive(false);stopPlayback();stopRecording();multi.clear();selected=upsert(frame,capturePose(),['camera']);selectedTrack='camera';if(!selectedTracks.includes('camera'))selectedTracks.push('camera');if(!visibleTracks.includes('camera'))visibleTracks.push('camera');syncTracks();refreshKeys();save();get('action-status').textContent='Camera key saved at frame '+frame;return frame;},
    selectSceneCamera(){if(!robot||execution!=='preview')return false;setActive(false);stopPlayback();cameraEditor.sync('camera');posing?.setPickable(true);keyframeFocus=true;syncTracks();return true;},
    deselectSceneCamera(){cameraEditor.sync('robot');syncTracks();},
    cameraChanged(){if(robot&&historyReady){keyframeFocus=true;save();}},
    state(){return {pose:pose?structuredClone(pose):null,playing,recording,active};},
    getWorkflowContext(){return robot?{home:structuredClone(home),pose:structuredClone(pose),controls:robot.controls}:null;},
    editWorkflow(action){if(!robot||execution!=='preview')throw Error('Switch to Simulation and wait for Ossie.');loadData(action);},
    previewWorkflow(action){if(!robot)throw Error('Wait for Ossie to load.');if(execution!=='preview')throw Error('Switch to Simulation to preview.');loadData(action);frame=0;runningFrame=0;startPlayback();},
    suspendForProject(){setActive(false);stopPlayback();stopRecording();if(robot)save();document.dispatchEvent(new Event('oe-path-cancel'));},
    stopWorkflow(){stopPlayback();stopRecording();},
    setExecutionTarget(target){finishTimingScale(true);document.dispatchEvent(new Event('oe-path-cancel'));setActive(false);stopPlayback();stopRecording();execution=target;const blocked=target!=='preview';posing?.setPickable(!blocked);if(blocked){robot?.sceneCamera?.finish();posing?.setPickable(false);}document.getElementById('reset-controls').disabled=blocked||!robot;document.getElementById('input-controls').disabled=blocked||!robot;get('controls').disabled=blocked||!robot;teleopButton.disabled=blocked;get('status').textContent=blocked?'Robot not connected. Choose Simulation to edit and play actions.':'';refreshPresets();poseLibrary?.refresh();trajectoryTemplates?.refresh();},
    connect(api) {
      robot = api;for(const axis of ['x','y']){get(axis).min=api.factory.bounds[axis][0];get(axis).max=api.factory.bounds[axis][1];}
      home = { x: api.initial?.x??5, y: api.initial?.y??5, heading: 0, joints: Object.fromEntries(api.controls.map(item => [item.id, item.home])) };
      pose = structuredClone(home);
      buildJoints(api.controls);
      get('drive').dataset.orderId='base';get('joints').prepend(get('drive'));
      reorder=mountControlOrder(get('joints'));
      load();
      pose = poseAt(frame);
      syncFields();
      refreshKeys();
      posePreview=mountPosePreview(api.scene,api.rig);posePreview.sync(pose,false);posePreview.setReference(pose);
      posePreview.bind({onApply:()=>{api.apply(pose);posePreview.setReference(pose);apply();},onReset:next=>{pose=next;apply();},onChange:apply});
      posing=mountPosing(posePreview.simulation,posePreview.rig,()=>pose,next=>{pose=next;changePose();});posing.setPickable(execution==='preview');
      poseLibrary=mountPoseLibrary({controls:api.controls,home:()=>structuredClone(home),read:()=>capturePose(),ready:()=>execution==='preview',posing:()=>active,hover:value=>posePreview.hover(value),edit:next=>{setActive(true);pose=next;apply();},key:()=>insert(),seek:browse,end:()=>end});
      trajectoryTemplates=mountTrajectoryTemplates({rig:posePreview.planning.rig,root:posePreview.planning.root,controls:api.controls,ready:()=>execution==='preview',read:()=>capturePose(),frame:()=>frame,end:()=>end,commit:entries=>{stopPlayback();for(const packet of entries){const key=upsert(packet.frame,packet.pose,packet.tracks);key.interpolation=packet.interpolation;}refreshKeys();save();}});
      waypoint=mountWaypoint(api.scene,api.factory,()=>pose,next=>{pose=next;changePose();},()=>setActive(true));
      paths=mountMotionPaths(api.scene,api.rig,()=>pose,at=>poseAt(at),()=>({end,tracks:selectedTracks,keys}));
      document.getElementById('reset-controls').disabled=execution!=='preview';document.getElementById('input-controls').disabled=execution!=='preview';
      mountPathAuthoring(api.scene,api.rig,{read:()=>structuredClone(pose),frame:()=>frame,walkable:p=>api.factory.clear(p.x,p.z),commit:entries=>{stopPlayback();for(const key of entries)upsert(key.frame,key.pose,key.tracks);end=Math.max(end,entries.at(-1).frame);refreshKeys();save();}});
      controlsUI=mountControlInput({active:()=>active,stop:()=>setActive(false),read:()=>pose,write:next=>{pose=next;changeDevicePose();},bounds:()=>robot.factory.bounds,controls:()=>robot.controls,turn:()=>posing.mode==='rotate',nudge:(move,rotate,dt,keyboard)=>{if(keyboard){posing.nudge(move,rotate,dt,true);return;}if(move.some(Boolean)){posing.endKeyboard();posing.setMode('translate');posing.nudge(move,[0,0,0],dt);}if(rotate.some(Boolean)){posing.endKeyboard();posing.setMode('rotate');posing.nudge([0,0,0],rotate,dt);}posing.endKeyboard();}});
      refreshPresets();
      setMode();controlsUI.refresh();historyReady=true;lastSaved=historySnapshot();updateHistory();
      get('controls').disabled = execution!=='preview';
      get('status').textContent = '';
      if (visible()) { apply(); robot.focus(); wasVisible = true; }
    },
    demoInit(){
      keys=[];end=180;name.value='Reach and lift';selectedTracks=[...bodyTracks];visibleTracks=[...allTracks];
      for(const [i,a] of [0,.45,1,.65,.15].entries()){
        const p=structuredClone(home);
        for(const c of robot.controls){
          let d=c.id.startsWith('Sp')?-.62:c.id.startsWith('Ep')?-.42:c.id==='TvC'?.12:c.id==='NwC'?.32:0;
          if(c.group==='Right arm')d*=.32;
          p.joints[c.id]=clamp(c.home+d*a,...c.limits);
        }
        p.heading+=.35*a;upsert(i*45,p,bodyTracks)
      }
      refreshKeys();seek(0);
    },
    demoSeek(t){seek(t*end)},
    unavailable() { get('status').textContent = 'Ossie model unavailable. Reload to retry.'; },
    workspaceChanged() {
      const isVisible = visible();
      if(!inputVisible())setActive(false);
      if (isVisible === wasVisible) return;
      held.clear();
      if (robot && isVisible) { apply(); robot.focus(); }
      if (!isVisible) { stopPlayback(); stopRecording(); }
      wasVisible = isVisible;
    },
  };
}
