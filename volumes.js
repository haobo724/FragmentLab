'use strict';
const palette = ['#52c9bb','#fa9374','#eec563','#a197f3','#66b0fe','#eb89b6'];
function colorFor(id) {
  if (id <= palette.length) return palette[id - 1];
  return '#' + [0,2,4].map(phase => Math.round(158 + 80 * Math.cos(id*2.4 + phase)).toString(16).padStart(2,'0')).join('');
}

// Analytic bone phantom with a head, neck, shaft and internal cavity.
// All four views use the same physical grid and the same two label fields.
function renderingPhantom(){
  const size=[128,104,192], spacing=[.75,.75,.75];
  const n=size.reduce((a,b)=>a*b);
  const values=new Int16Array(n).fill(-900);
  const fragments=new Uint16Array(n), interior=new Uint16Array(n);
  for(let i=0;i<n;i++){
    const z=Math.floor(i/(128*104))-96;
    const x=i%128-64, y=Math.floor(i/128)%104-52;
    const cx=13+.065*(z+20)+3*Math.sin(z*.04);
    const r=15+11*Math.exp(-(((z-31)/22)**2))+7*Math.exp(-(((z+76)/18)**2));
    const shaft=Math.hypot(x-cx,y*.95,Math.max(0,z-26,-72-z)*1.6)-r;
    const head=Math.hypot(x+28,y+1,z-57)-25;
    const trochanter=Math.hypot((x-30)*1.05,y-2,(z-39)*.8)-17;
    const t=Math.max(0,Math.min(1,((x+28)*48-(z-57)*34)/3460));
    const neck=Math.hypot(x+28-48*t,y+1-t,z-57+34*t)-17;
    const d=Math.min(shaft,head,trochanter,neck);
    if(d>1.5)continue;
    const cut=z+.62*(x-cx)-.28*y+2.2*Math.sin(.28*x+.14*y)+1.2*Math.sin(.4*y)+5;
    const wedge=z-.92*(x-cx)+.18*y+24+1.6*Math.cos(.41*y);
    const id=cut>0?2:wedge>0?3:1;
    const gap=Math.min(Math.abs(cut)-1.15,cut<0?Math.abs(wedge)-1.05:Infinity);
    // Partial volume at the synthetic outer surface and at both fracture planes.
    const fill=Math.min(1,Math.max(0,.5+Math.min(-d,gap)/2.4));
    const texture=55*Math.sin(.55*x+.3*y)*Math.cos(.72*z-.31*x)+35*Math.sin(x*y+z);
    const depth=3.7+1.3*Math.cos(.1*z+.05*x);
    const hu=230+texture+820*Math.min(1,Math.max(0,(d+depth)/1.8));
    values[i]=Math.round(-900+(hu+900)*fill);
    if(d>0 || gap<0)continue;
    fragments[i]=id;
    if(d < -8.5 && z > -80)interior[i]=4;
  }
  return {size,spacing,values,masks:[fragments,interior],kind:'gallery'};
}

// All arrays have x as the fastest dimension. The examples use analytic solids only.
function phantom(kind) {
  if(kind==='gallery')return renderingPhantom();
  const size = [96,72,112], spacing = [0.85,0.85,1];
  const n = size.reduce((a,b)=>a*b);
  const values = new Int16Array(n), gt = new Uint16Array(n);
  const before = gt.slice(), after = gt.slice(), contact = gt.slice();
  for(let i=0;i<n;i++) {
    const z = Math.floor(i/6912)-56, x = i%96-48, y = Math.floor(i/96)%72-36;
    const px=x-.19*z-4*Math.sin(z*.056), py=y-.04*z;
    const r=14 + 11*Math.exp(-((z-34)**2)/182) + 7*Math.exp(-((z+34)**2)/132);
    const d=Math.hypot(px,py*1.12)/r;
    const seam=z-.48*px+3*Math.sin(py*.22)+2*Math.cos(px*.3);
    const inside=d<1 && (Math.abs(z)<36 || d*d+((Math.abs(z)-36)/14)**2<1);
    values[i]=inside ? (d>.78?980:340)+50*Math.sin(x*y+z) : -850;
    if(!inside) continue;
    if(Math.abs(seam)<.8) values[i]=60;
    gt[i]=seam>0 ? 2 : 1;
    after[i]=seam>.9 ? 2 : 1;
    before[i]=kind==='merge' ? 1 : (z < -25 + px*.25 ? 3 : after[i]);
    contact[i]=Math.abs(seam)<2.1 ? 2 : 1;
  }
  return {size,spacing,values,masks:kind==='contact'?[contact,gt]:[before,after,gt],kind};
}

async function readLocal(file) {
  if (file.size < 32 || file.size > 32 + 8*16777216) throw Error('Invalid file size. Check the crop limits.');
  const raw=await file.arrayBuffer(), header=new DataView(raw);
  if(header.getUint32(0)!==0x464c4231) throw Error('Expected a Fragment Lab file created by prepare.py.');
  const size=[0,1,2].map(i=>header.getUint32(4+4*i,true));
  const spacing=[0,1,2].map(i=>header.getFloat32(16+4*i,true));
  const count=header.getUint32(28,true), n=size.reduce((a,b)=>a*b);
  if(![2,3].includes(count) || size.some(v=>v<2 || v>1024) || n>16777216 ||
     spacing.some(v=>!Number.isFinite(v) || v<=0) || raw.byteLength!==32+2*n*(count+1))
    throw Error('Invalid dimensions, spacing or panel count.');
  const masks=Array.from({length:count},(_,i)=>new Uint16Array(raw,32+2*n*(i+1),n));
  for(const mask of masks) if(idsOf(mask).length>64) throw Error('Too many instances in one panel.');
  return {size,spacing,values:new Int16Array(raw,32, n),masks,kind:'local'};
}

function idsOf(mask) {
  const ids=new Set(mask);
  ids.delete(0);
  return [...ids].sort((a,b)=>a-b);
}

// Pad by one voxel so surfaces close even where the crop intersects a label.
function surface(data, mask, id) {
  const [nx,ny,nz]=data.size, sx=nx+2, sy=ny+2;
  const binary=new Uint8Array(sx*sy*(nz+2));
  for(let z=0;z<nz;z++) for(let y=0;y<ny;y++){
    const from=(z*ny+y)*nx, to=((z+1)*sy+y+1)*sx+1;
    for(let x=0;x<nx;x++) binary[to+x]=Number(mask[from+x]===id);
  }
  const image=vtk.Common.DataModel.vtkImageData.newInstance();
  image.setDimensions(sx,sy,nz+2);
  image.setSpacing(...data.spacing);
  image.setOrigin(...data.spacing.map(v=>-v));
  const scalars=vtk.Common.Core.vtkDataArray.newInstance({values:binary,numberOfComponents:1});
  image.getPointData().setScalars(scalars);
  const mc=vtk.Filters.General.vtkImageMarchingCubes.newInstance({
    contourValue:.5, computeNormals:true, mergePoints:true
  });
  mc.setInputData(image);
  const poly=mc.getOutputData();
  mc.delete(); image.delete(); scalars.delete();
  return poly;
}

// Average lighting normals only. Never move a vertex or alter the masks.
function setSoftLighting(mesh,soft) {
  const normals=mesh.poly.getPointData().getNormals();
  if(!normals || Boolean(mesh.originalNormals)===soft)return;
  const v=normals.getData(), faces=mesh.poly.getPolys().getData();
  if(!soft){
    v.set(mesh.originalNormals);
    mesh.originalNormals=null;
    normals.modified();
    mesh.poly.modified();
    return;
  }
  mesh.originalNormals=v.slice();
  for(let pass=0;pass<4;pass++){
    const sum=v.slice();
    for(let i=0;i<faces.length;i+=4){
      const a=3*faces[i+1],b=3*faces[i+2],c=3*faces[i+3];
      for(let j=0;j<3;j++){
        sum[a+j]+=v[b+j]+v[c+j];
        sum[b+j]+=v[a+j]+v[c+j];
        sum[c+j]+=v[a+j]+v[b+j];
      }
    }
    for(let i=0;i<v.length;i+=3){
      const length=Math.hypot(sum[i],sum[i+1],sum[i+2])||1;
      for(let j=0;j<3;j++)v[i+j]=sum[i+j]/length;
    }
  }
  normals.modified();
  mesh.poly.modified();
}
