/* Local vtk.js view: scalar CT volume + unchanged segmentation meshes.
 * Coordinates are shared ROI-relative LPS mm. X is the fastest array dimension.
 */
window.FragmentVTK = function(host, model, volume, options={}) {
  const V=vtk, panels=options.panels, scenes=[], owned=[], subscriptions=[];
  let syncing=false, disposed=false, renderPending=false;
  const keep=o=>(owned.push(o),o), rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
  const image=keep(V.Common.DataModel.vtkImageData.newInstance());
  image.setDimensions(...volume.shape.slice().reverse());
  image.setSpacing(...volume.spacing_zyx.slice().reverse());
  image.setOrigin(0,0,0);
  image.getPointData().setScalars(keep(V.Common.Core.vtkDataArray.newInstance({name:'CT',values:volume.values,numberOfComponents:1})));
  const ext=volume.shape.map((n,i)=>(n-1)*volume.spacing_zyx[i]).reverse();
  const bounds=ext.flatMap(n=>[0,n]), center=ext.map(n=>n/2), radius=Math.hypot(...ext)/2;
  function render(){if(disposed||renderPending)return;renderPending=true;requestAnimationFrame(()=>{renderPending=false;if(!disposed){scenes.forEach(s=>s.rw.render());host.dataset.vtkState=JSON.stringify({engine:'vtk.js 37.0.4',shape:volume.shape,spacing:volume.spacing_zyx,panels:scenes.map(s=>({camera:cameraState(s.cam),meshCount:s.meshes.length,ctVisible:s.volume.getVisibility()}))})}})}
  function cameraState(cam){return {position:[...cam.getPosition()],focalPoint:[...cam.getFocalPoint()],viewUp:[...cam.getViewUp()],parallelScale:cam.getParallelScale(),parallelProjection:cam.getParallelProjection(),viewAngle:cam.getViewAngle()}}
  function applyCamera(cam,state){cam.setPosition(...state.position);cam.setFocalPoint(...state.focalPoint);cam.setViewUp(...state.viewUp);cam.setParallelScale(state.parallelScale);cam.setParallelProjection(state.parallelProjection);cam.setViewAngle(state.viewAngle)}
  host.replaceChildren();host.style.display='grid';host.style.gridTemplateColumns=`repeat(${panels.length},minmax(0,1fr))`;
  for(const panel of panels){
    const cell=document.createElement('section');cell.className='vtk-pane';
    const heading=document.createElement('div');heading.className='vtk-label';heading.textContent=panel.title;
    const container=document.createElement('div');container.className='vtk-canvas';
    cell.append(container,heading);host.append(cell);
    const grw=V.Rendering.Misc.vtkGenericRenderWindow.newInstance({background:[.018,.028,.042],listenWindowResize:false});
    grw.setContainer(container);grw.resize();
    const renderer=grw.getRenderer(),rw=grw.getRenderWindow(),cam=renderer.getActiveCamera();
    const mapper=keep(V.Rendering.Core.vtkVolumeMapper.newInstance());mapper.setInputData(image);
    mapper.setSampleDistance(Math.min(...volume.spacing_zyx)*(options.sampleStep??.7));
    const actor=keep(V.Rendering.Core.vtkVolume.newInstance());actor.setMapper(mapper);
    const color=keep(V.Rendering.Core.vtkColorTransferFunction.newInstance());
    color.addRGBPoint(-1000,.05,.07,.1);color.addRGBPoint(150,.39,.24,.16);color.addRGBPoint(400,.8,.67,.5);color.addRGBPoint(1100,1,.95,.84);color.addRGBPoint(3000,1,1,1);
    const opacity=keep(V.Common.DataModel.vtkPiecewiseFunction.newInstance());
    const prop=actor.getProperty();prop.setRGBTransferFunction(0,color);prop.setScalarOpacity(0,opacity);
    prop.setScalarOpacityUnitDistance(0,1);prop.setInterpolationTypeToLinear();prop.setShade(true);prop.setAmbient(.28);prop.setDiffuse(.75);prop.setSpecular(.22);prop.setSpecularPower(18);
    renderer.addVolume(actor);
    const meshes=[];
    for(const m of model.meshes.filter(m=>panel.accepts?panel.accepts(m):m.layer===panel.layer)){
      const meshMapper=keep(V.Rendering.Core.vtkMapper.newInstance());
      meshMapper.setInputData(m.poly);meshMapper.setScalarVisibility(false);
      const meshActor=keep(V.Rendering.Core.vtkActor.newInstance());meshActor.setMapper(meshMapper);
      const p=meshActor.getProperty();p.setColor(...rgb(panel.tint?.(m)??m.color));p.setAmbient(.3);p.setDiffuse(.7);p.setSpecular(.18);p.setSpecularPower(20);p.setInterpolationToPhong();
      renderer.addActor(meshActor);meshes.push({actor:meshActor,source:m});
    }
    scenes.push({grw,renderer,rw,cam,volume:actor,opacity,meshes,container,title:panel.title,panel});
  }
  function setCamera(direction=options.direction??[.65,-1.6,.65]){
    syncing=true;
    const len=Math.hypot(...direction),distance=radius*3.5;
    for(const s of scenes){s.cam.setPosition(...center.map((v,i)=>v+direction[i]/len*distance));s.cam.setFocalPoint(...center);s.cam.setViewUp(0,0,1);s.cam.setParallelProjection(true);s.cam.setParallelScale(radius*(options.scale??.95));s.renderer.resetCameraClippingRange(bounds)}
    syncing=false;render();
  }
  for(const s of scenes)subscriptions.push(s.cam.onModified(()=>{
    if(syncing||disposed)return;syncing=true;const state=cameraState(s.cam);
    for(const other of scenes){if(other!==s)applyCamera(other.cam,state);other.renderer.resetCameraClippingRange(bounds)}
    syncing=false;render();
  }));
  function update(settings){
    for(const s of scenes){
      s.volume.setVisibility(settings.ct!==false && s.panel.volume!==false);
      const a=settings.ctOpacity??.25,t=settings.threshold??180;
      s.opacity.removeAllPoints();s.opacity.addPoint(-32768,0);s.opacity.addPoint(t,0);s.opacity.addPoint(t+180,.12*a);s.opacity.addPoint(t+600,.5*a);s.opacity.addPoint(3000,.85*a);
      for(const {actor,source:m} of s.meshes){
        const material=actor.getProperty();
        material.setColor(...rgb(settings.ivory?'#ead6b4':s.panel.tint?.(m)??m.color));
        material.setSpecular(settings.soft ? .085 : .18);
        material.setSpecularPower(settings.soft?12:20);
        actor.setVisibility(settings.labels!==false && (m.kind!=='core'||settings.core!==false));
        const opacity=m.kind==='core'?(settings.coreOpacity??.13):m.kind==='contact'?(settings.alpha??.95):(settings.surfaceOpacity??.85);
        actor.getProperty().setOpacity(opacity*(s.panel.opacity?.(m)??1));
      }
    }render();
  }
  const observer=new ResizeObserver(()=>{for(const s of scenes)s.grw.resize();render()});observer.observe(host);
  setCamera();update(options);
  return {update,setCamera,
    state:()=>({engine:'vtk.js 37.0.4',dimensions:volume.shape.slice().reverse(),spacing:volume.spacing_zyx.slice().reverse(),bounds,panels:scenes.map(s=>({title:s.title,camera:cameraState(s.cam),meshCount:s.meshes.length,ctVisible:s.volume.getVisibility()}))}),
    capture:async(light=false)=>{
      const urls=[];
      try{for(const s of scenes){if(light)s.renderer.setBackground(1,1,1);const promise=s.grw.getApiSpecificRenderWindow().captureNextImage('image/png',{size:[Math.floor(2280/scenes.length),960]});s.rw.render();urls.push(await promise)}}
      finally{for(const s of scenes)s.renderer.setBackground(.018,.028,.042);render()}
      return urls;
    },
    dispose:()=>{disposed=true;observer.disconnect();subscriptions.forEach(s=>s.unsubscribe());scenes.forEach(s=>{s.grw.getInteractor().unbindEvents();s.grw.setContainer(null);s.grw.delete()});owned.reverse().forEach(o=>o.delete());host.replaceChildren()}
  };
};
