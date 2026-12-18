'use strict';
const palette = ['#52c9bb','#fa9374','#eec563','#a197f3','#66b0fe','#eb89b6'];
function colorFor(id) {
  if (id <= palette.length) return palette[id - 1];
  return '#' + [0,2,4].map(phase => Math.round(158 + 80 * Math.cos(id*2.4 + phase)).toString(16).padStart(2,'0')).join('');
}

// All arrays have x as the fastest dimension. The examples use analytic solids only.
function phantom(kind) {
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
