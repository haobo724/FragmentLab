'use strict';
const $=id=>document.getElementById(id);
const examples={
  gallery:['Volume and surface rendering','Rotate one view to compare four vtk.js rendering techniques on the same synthetic femur.'],
  merge:['Inspect a merged instance','Two fragments share one label. Compare the proposed separation with the reference.'],
  split:['Inspect a split instance','An extra label divides the lower fragment. Check the join against the reference.'],
  contact:['Explore the contact region','Hide the core to inspect the contact band between the two fragments.'],
  local:['Compare local segmentations','The panels share a voxel grid and camera. Label IDs are shown as provided.']
};
const galleryPanels=[
  {title:'CT volume', accepts:()=>false},
  {title:'Label surfaces', volume:false, accepts:m=>m.layer===0},
  {title:'Hybrid overlay', accepts:m=>m.layer===0 && m.id===3},
  {title:'Translucent shell', volume:false, accepts:()=>true,
    tint:m=>m.layer===0?'#84cbea':'#ffb457', opacity:m=>m.layer===0 ? .24 : 1}
];
let data,panels,control,meshes=[],busy=false;
function settings(){
  return {ct:$('ct').checked, labels:$('labels').checked, core:$('core').checked,
    ivory:$('material').value==='bone',soft:$('soft').checked,
    ctOpacity:$('strength').value/100,threshold:+$('threshold').value,
    surfaceOpacity:$('opacity').value/100,alpha:$('opacity').value/100,coreOpacity:.22};
}
function lock(flag){
  busy=flag;
  document.querySelectorAll('button,input,select').forEach(el=>el.disabled=flag);
  $('stage').style.pointerEvents=flag?'none':'';
}
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function show(input){
  if(busy) return;
  lock(true);
  $('error').textContent='';
  try{
    const next=typeof input==='string'?phantom(input):await readLocal(input);
    control?.dispose(); control=null;
    meshes.forEach(m=>m.poly.delete()); meshes=[];
    data=next;
    const {kind,size,spacing,values,masks}=data;
    const titles=kind==='contact'?['Core & contact','Reference']:['Before','After','Reference'];
    const gallery=kind==='gallery';
    const fields=masks.map((mask,layer)=>({title:titles[layer],layer,ids:idsOf(mask)}));
    panels=gallery?galleryPanels:fields;
    document.body.classList.toggle('gallery',gallery);
    $('mode').hidden=gallery;
    $('strength').value=gallery?68:22;
    $('opacity').value=gallery?100:94;
    $('threshold').value=180;
    $('material').value='labels';
    $('source').textContent=kind==='local'?'LOCAL VOLUME':'SYNTHETIC DEMO';
    $('title').textContent=examples[kind][0];
    $('note').textContent=examples[kind][1];
    $('coreLabel').hidden=kind!=='contact';
    $('core').checked=$('ct').checked=$('labels').checked=true;
    document.querySelectorAll('.switch button').forEach(b=>b.classList.toggle('selected',b.id===kind));
    $('mode').value='3d'; $('vtk').hidden=false; $('slices').hidden=true;
    $('error').textContent='Building surfaces…';
    await frame();
    for(const panel of fields) for(const id of panel.ids){
      const layer=panel.layer;
      const type=kind==='contact' && layer===0 ? (id===1?'core':'contact') : 'instance';
      const mesh={layer,id,kind:type,color:colorFor(id),poly:surface(data,masks[layer],id)};
      setSoftLighting(mesh,$('soft').checked);
      meshes.push(mesh);
    }
    const volume={shape:[...size].reverse(),spacing_zyx:[...spacing].reverse(),values};
    const camera=gallery?{direction:[-.32,-1.7,.32],scale:.84,sampleStep:.4}:{};
    control=FragmentVTK($('vtk'),{meshes},volume,{panels,...camera,...settings()});
    $('vtk').querySelectorAll('.vtk-label').forEach((el,i)=>{
      if(gallery)return;
      const count=panels[i].ids.length;
      if(kind!=='contact') el.textContent+='  ·  '+count+(count===1?' ID':' IDs');
    });
    $('error').textContent='';
    switchView();
  }catch(e){$('error').textContent=e.message}
  finally{lock(false); $('export').disabled=!control; $('open').value=''}
}
function switchView(){
  if(!control)return;
  const mode=$('mode').value, is3d=mode==='3d';
  $('slices').hidden=is3d;
  // Keep the 3D canvases sized while browsing slices.
  $('vtk').style.visibility=is3d?'visible':'hidden';
  document.querySelectorAll('.volume').forEach(el=>el.hidden=!is3d);
  $('sliceBox').hidden=is3d;
  $('hint').textContent=is3d?'Drag to rotate  ·  Scroll to zoom  ·  Shift + drag to pan':'Scroll to browse linked slices  ·  Bone window 1,800 / 400 HU';
  if(!is3d){
    $('slice').max=data.size[+mode]-1;
    $('slice').value=Math.floor(data.size[+mode]/2);
  }
  update();
}
function drawSlices(){
  const axis=+$('mode').value, pos=+$('slice').value;
  const [u,v]=[0,1,2].filter(a=>a!==axis), [nx,ny]=data.size;
  const w=data.size[u],h=data.size[v], sp=data.spacing;
  $('number').textContent=(pos+1)+' / '+data.size[axis];
  const host=$('slices'), s=settings();
  host.replaceChildren();
  host.style.gridTemplateColumns='repeat('+panels.length+',minmax(0,1fr))';
  for(const panel of panels){
    const piece=document.createElement('section');piece.className='vtk-pane';
    const title=document.createElement('div');title.className='vtk-label';title.textContent=panel.title;
    const c=document.createElement('canvas');c.width=w;c.height=h;c.className='slice';
    const ctx=c.getContext('2d'), pixels=ctx.createImageData(w,h), out=pixels.data;
    const xyz=[0,0,0];xyz[axis]=pos;
    const colors=new Map(panel.ids.map(id=>[id,parseInt(colorFor(id).slice(1),16)]));
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      xyz[u]=i;xyz[v]=v===2?h-1-j:j;
      const k=(xyz[2]*ny+xyz[1])*nx+xyz[0], offset=4*(j*w+i);
      const gray=s.ct?Math.max(0,Math.min(255,(data.values[k]+500)*255/1800)):0;
      const id=data.masks[panel.layer][k], color=colors.get(id);
      const core=data.kind==='contact' && panel.layer===0 && id===1;
      const alpha=s.labels && id && (!core||s.core)?(core?s.coreOpacity:s.alpha):0;
      for(let b=0;b<3;b++)out[offset+b]=gray*(1-alpha)+alpha*((color>>(16-8*b))&255);
      out[offset+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    const ratio=w*sp[u]/(h*sp[v]);
    const cellW=(host.clientWidth-10*(panels.length-1))/panels.length;
    const width=Math.min(cellW,host.clientHeight*ratio);
    Object.assign(c.style,{width:width+'px',height:(width/ratio)+'px',objectFit:'fill',left:'50%',top:'50%',transform:'translate(-50%,-50%)'});
    piece.append(c,title);host.append(piece);
  }
}
function update(){
  $('hu').textContent=$('threshold').value+' HU';
  if(!control)return;
  const s=settings();
  for(const mesh of meshes)setSoftLighting(mesh,s.soft);
  $('legend').textContent=data.kind==='gallery'?'Gold marks one fragment in the overlay and the interior in the final view.':
    data.kind==='contact'?'Teal · Core     /     Coral · Contact (left panel)':'Colors indicate label IDs, not accuracy.';
  if(s.ivory && $('mode').value==='3d')$('legend').textContent='Bone ivory uses a single surface color. Switch to label colors to distinguish IDs.';
  control.update(s);
  if($('mode').value!=='3d')drawSlices();
}
$('slices').onwheel=e=>{
  e.preventDefault();
  if(!busy){$('slice').value=+$('slice').value+Math.sign(e.deltaY);update()}
};
window.addEventListener('resize',()=>{if(control && !busy && $('mode').value!=='3d')drawSlices()});
$('mode').onchange=switchView;
$('reset').onclick=()=>{control?.setCamera();switchView()};
for(const id of ['opacity','ct','labels','threshold','strength','slice','core','material','soft'])$(id).oninput=update;
for(const id of ['gallery','merge','split','contact'])$(id).onclick=()=>show(id);
$('open').onchange=e=>{if(e.target.files.length)show(e.target.files[0])};
$('export').onclick=async()=>{
  if(!control||busy)return;
  lock(true);
  try{
    const is3d=$('mode').value==='3d';
    const images=is3d?await control.capture(true):[...document.querySelectorAll('.slice')];
    const c=document.createElement('canvas');c.width=2400;c.height=1350;
    const ctx=c.getContext('2d'), w=2280/images.length;
    ctx.fillStyle='white';ctx.fillRect(0,0,2400,1350);
    ctx.fillStyle='#15374a';ctx.font='bold 48px sans-serif';ctx.fillText($('title').textContent,60,90);
    ctx.font='25px sans-serif';ctx.fillText($('source').textContent+'   /   '+$('legend').textContent,60,145);
    for(const [i,item] of images.entries()){
      let image=item, ratio;
      if(is3d){image=new Image();image.src=item;await image.decode();ratio=image.width/image.height}
      else {ratio=item.getBoundingClientRect().width/item.getBoundingClientRect().height}
      const width=Math.min(w-8,960*ratio),height=width/ratio;
      ctx.font='bold 30px sans-serif';ctx.fillText(panels[i].title,60+i*w,215);
      ctx.drawImage(image,60+i*w+(w-width)/2,230+(960-height)/2,width,height);
    }
    ctx.font='25px sans-serif';
    const desc=is3d?'3D   /   Threshold '+$('threshold').value+' HU   /   CT intensity '+$('strength').value+'%':
      $('mode').selectedOptions[0].text+'   /   Slice '+$('number').textContent;
    ctx.fillText(desc+'   /   CT '+($('ct').checked?'on':'off')+'   /   Labels '+($('labels').checked?$('opacity').value+'%':'off'),60,1280);
    const link=document.createElement('a');link.download='fragment-lab.png';link.href=c.toDataURL();link.click();
  }catch(e){$('error').textContent=e.message}finally{lock(false)}
};
window.getVTKState=()=>control?.state();
show('gallery');
