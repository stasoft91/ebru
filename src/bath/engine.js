import {vertex,fragment,shaders} from './shaders.js';
import {RECIPES,makeGround,rgb,dropDuration,dropAreaFraction} from './ground.js';
export const FIXED_DT=1/60;
export class ViscousBath{
 constructor(canvas,{width=2560,height=1440,flowWidth=512,mapWidth=1920,paintWidth=3840,draft=false,diffusionIterations=draft?5:12,projectionIterations=draft?32:64}={}){
  this.diffusionIterations=diffusionIterations;this.projectionIterations=projectionIterations;
  this.canvas=canvas;this.draft=draft;this.camera=[0,0,1,0];this.exposure=1;this.gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});const g=this.gl;
  if(!g||!g.getExtension('EXT_color_buffer_float')||!g.getExtension('OES_texture_float_linear'))throw new Error('This bath needs WebGL 2 with floating-point textures.');
  this.programs={};for(const name of Object.keys(shaders))this.programs[name]=this.program(fragment(name));
  this.vao=g.createVertexArray();g.bindVertexArray(this.vao);this.resources=[];
  this.flowWidth=flowWidth;this.flowHeight=flowWidth*9/16;this.texel=[1/flowWidth,1/this.flowHeight];
  this.velocity=this.pair(flowWidth,this.flowHeight);this.velocityOriginal=this.target(flowWidth,this.flowHeight);this.pressure=this.pair(flowWidth,this.flowHeight);this.divergence=this.target(flowWidth,this.flowHeight);
  this.pressureLevels=[{p:this.pressure,rhs:this.divergence,residual:this.target(flowWidth,this.flowHeight)}];
  for(let w=flowWidth/2;w>=16;w/=2){this.pressureLevels.push({p:this.pair(w,w*9/16),rhs:this.target(w,w*9/16),residual:this.target(w,w*9/16)});}
  this.mapping=this.pair(mapWidth,mapWidth*9/16);this.mapForward=this.target(mapWidth,mapWidth*9/16);this.mapBackward=this.target(mapWidth,mapWidth*9/16);
  this.paint=this.pair(paintWidth,paintWidth*9/16,g.RGBA16F,g.HALF_FLOAT);
  this.deposits=this.target(220,3);this.settings={viscosity:.68,drag:2.4,lighting:1};this.tool=null;this.activeDrop=null;this.dropColor=[0,0,0];this.dropPigment=0;this.width=width;this.height=height;this.resize(width,height);this.reset();
 }
 program(code){const g=this.gl,p=g.createProgram();for(const [kind,source] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,code]]){const s=g.createShader(kind);g.shaderSource(s,source);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw new Error(g.getShaderInfoLog(s));g.attachShader(p,s);g.deleteShader(s);}g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw new Error(g.getProgramInfoLog(p));return {program:p,uniforms:new Map()};}
 target(w,h,format=this.gl.RGBA32F,type=this.gl.FLOAT){const g=this.gl,texture=g.createTexture();g.bindTexture(g.TEXTURE_2D,texture);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.texImage2D(g.TEXTURE_2D,0,format,w,h,0,g.RGBA,type,null);const fbo=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,fbo);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,texture,0);if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw new Error('Floating-point framebuffer is incomplete');const t={w,h,texture,fbo};this.resources.push(t);return t;}
 pair(w,h,format,type){return {read:this.target(w,h,format,type),write:this.target(w,h,format,type),swap(){[this.read,this.write]=[this.write,this.read];}};}
 run(name,target,values={}){const g=this.gl,p=this.programs[name];g.bindVertexArray(this.vao);g.useProgram(p.program);g.bindFramebuffer(g.FRAMEBUFFER,target?.fbo||null);g.viewport(0,0,target?.w||this.canvas.width,target?.h||this.canvas.height);let unit=0;
  for(const [key,value]of Object.entries({texel:this.texel,dt:FIXED_DT,...values})){let loc=p.uniforms.get(key);if(loc===undefined){loc=g.getUniformLocation(p.program,key);p.uniforms.set(key,loc);}if(loc===null)continue;if(value?.texture){g.activeTexture(g.TEXTURE0+unit);g.bindTexture(g.TEXTURE_2D,value.texture);g.uniform1i(loc,unit++);}else if(Array.isArray(value)){if(value.length===2)g.uniform2fv(loc,value);else if(value.length===3)g.uniform3fv(loc,value);else g.uniform4fv(loc,value);}else if(key==='count')g.uniform1i(loc,value);else g.uniform1f(loc,value);}
  g.drawArrays(g.TRIANGLES,0,3);
 }
 clear(target){const g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,target.fbo);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);}
 resize(width,height){this.canvas.width=width;this.canvas.height=height;}
 reset(seed=84,recipe='mineral',ground='stone'){
  this.seed=seed;this.recipe=recipe;this.ground=ground;this.performanceScene=undefined;this.camera=[0,0,1,0];this.exposure=1;this.frame=0;this.tool=null;this.activeDrop=null;
  for(const target of [this.velocity.read,this.velocity.write,this.pressure.read,this.pressure.write])this.clear(target);
  const ops=makeGround(seed,recipe,ground),data=new Float32Array(220*3*4);
  ops.forEach((o,i)=>{data.set([o.x,o.y,o.radius,o.pigment/5],i*4);data.set([...o.color,0],(220+i)*4);data.set([o.phase,o.irregularity,o.tone,0],(440+i)*4);});
  const g=this.gl;g.bindTexture(g.TEXTURE_2D,this.deposits.texture);g.texSubImage2D(g.TEXTURE_2D,0,0,0,220,3,g.RGBA,g.FLOAT,data);
  this.run('seed',this.paint.read,{deposits:this.deposits,count:ops.length,baseColor:rgb(RECIPES[recipe].colors[0])});this.run('identity',this.mapping.read);this.draw();
 }
 bake(){this.run('bake',this.paint.write,{paint:this.paint.read,map:this.mapping.read,dropColor:this.dropColor,dropPigment:this.dropPigment});this.paint.swap();this.run('identity',this.mapping.read);}
 deposit(x,y,radius=.05,pigment=3,animation=null){if(this.activeDrop)this.finishDrop();this.bake();this.dropColor=rgb(RECIPES[this.recipe].colors[pigment]);this.dropPigment=pigment/5;this.activeDrop={x,y,radius,pigment,age:0,previous:0,phase:this.frame*.318,animation,duration:(animation?.durationSteps/60)||dropDuration(radius,pigment,this.recipe,this.settings.viscosity)};}
 growDrop(){const d=this.activeDrop;if(!d)return;d.age+=FIXED_DT;
  // The first update is the contact frame. Subsequent updates spread the
  // paint, rather than accelerating toward a target area before the beat.
  const age=Math.max(0,d.age-FIXED_DT),radius=d.radius*Math.sqrt(dropAreaFraction(age,d.duration)),areaIncrement=Math.max(0,radius*radius-d.previous*d.previous);
  this.run('deposit',this.mapping.write,{source:this.mapping.read,point:[d.x/(16/9),d.y],areaIncrement,phase:d.phase});this.mapping.swap();d.previous=radius;
  if(age+1e-9>=d.duration)this.finishDrop();
 }
 finishDrop(){if(!this.activeDrop)return;this.bake();this.activeDrop=null;}
 force(tool=this.tool,dragLoss=this.settings.drag){const t=tool||{x:0,y:0,vx:0,vy:0,teeth:1,radius:.008,spacing:.06,angle:0,strength:0};
  this.run('force',this.velocity.write,{source:this.velocity.read,toolPoint:[t.x,t.y],toolVelocity:[t.vx,t.vy],toolRadius:t.radius||.009,toolStrength:t.strength??35,teeth:t.teeth||1,spacing:t.spacing||.06,combAngle:t.angle||0,alternate:t.alternate?1:0,dragLoss});this.velocity.swap();
 }
 smoothPressure(level,iterations){const texel=[1/level.p.read.w,1/level.p.read.h];for(let i=0;i<iterations;i++){this.run('pressure',level.p.write,{source:level.p.read,divergence:level.rhs,texel});level.p.swap();}}
 pressureCycle(index=0){const level=this.pressureLevels[index],texel=[1/level.p.read.w,1/level.p.read.h];if(index===this.pressureLevels.length-1){this.smoothPressure(level,this.draft?28:64);return;}
  this.smoothPressure(level,this.draft?3:5);this.run('residual',level.residual,{source:level.p.read,divergence:level.rhs,texel});const coarse=this.pressureLevels[index+1];
  this.run('restrict',coarse.rhs,{source:level.residual,fineTexel:texel});this.clear(coarse.p.read);this.pressureCycle(index+1);
  this.run('prolong',level.p.write,{source:level.p.read,pressure:coarse.p.read});level.p.swap();this.smoothPressure(level,this.draft?3:5);
 }
 project(iterations=64){this.run('divergence',this.divergence,{velocity:this.velocity.read});for(let i=0;i<Math.ceil(iterations/32);i++)this.pressureCycle();this.run('project',this.velocity.write,{velocity:this.velocity.read,pressure:this.pressure.read});this.velocity.swap();}

 step(tool=this.tool){
  this.run('advectVelocity',this.velocity.write,{source:this.velocity.read,velocity:this.velocity.read});this.velocity.swap();
  this.run('copy',this.velocityOriginal,{source:this.velocity.read});
  const viscosity=.000035+this.settings.viscosity*.00038;
  for(let i=0;i<this.diffusionIterations;i++){this.run('diffuse',this.velocity.write,{source:this.velocity.read,original:this.velocityOriginal,viscosity});this.velocity.swap();}
  if(Array.isArray(tool)){if(!tool.length)this.force(null);else tool.forEach((t,i)=>this.force(t,i?0:this.settings.drag));}else this.force(tool);this.project(this.projectionIterations);
  this.run('advectMap',this.mapForward,{source:this.mapping.read,velocity:this.velocity.read});
  this.run('advectMap',this.mapBackward,{source:this.mapForward,velocity:this.velocity.read,dt:-FIXED_DT});
  this.run('correctMap',this.mapForward,{original:this.mapping.read,backwardMap:this.mapBackward});
  this.run('advectCorrected',this.mapping.write,{source:this.mapForward,original:this.mapping.read,velocity:this.velocity.read,mapTexel:[1/this.mapping.read.w,1/this.mapping.read.h]});this.mapping.swap();
  this.growDrop();this.frame++;if(this.frame%240===0&&!this.activeDrop)this.bake();
 }
 draw(){this.run('render',null,{paint:this.paint.read,map:this.mapping.read,dropColor:this.dropColor,dropPigment:this.dropPigment,outputTexel:[1/this.canvas.width,1/this.canvas.height],lighting:this.settings.lighting,camera:this.camera,exposure:this.exposure});}
 present(canvas){const g=this.gl;this.presentation||=this.target(canvas.width,canvas.height,g.RGBA8,g.UNSIGNED_BYTE);g.bindTexture(g.TEXTURE_2D,this.presentation.texture);g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,true);g.texSubImage2D(g.TEXTURE_2D,0,0,0,g.RGBA,g.UNSIGNED_BYTE,canvas);g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,false);this.run('copy',null,{source:this.presentation});}
 read(target){const g=this.gl,data=new Float32Array(target.w*target.h*4);g.bindFramebuffer(g.FRAMEBUFFER,target.fbo);g.readPixels(0,0,target.w,target.h,g.RGBA,g.FLOAT,data);return data;}
 metrics(){this.run('divergence',this.divergence,{velocity:this.velocity.read});const d=this.read(this.divergence),v=this.read(this.velocity.read);let sum=0,energy=0,max=0,finite=true;for(let i=0;i<d.length;i+=4){sum+=d[i]**2;energy+=v[i]**2+v[i+1]**2;max=Math.max(max,Math.hypot(v[i],v[i+1]));finite&&=Number.isFinite(d[i])&&Number.isFinite(v[i])&&Number.isFinite(v[i+1]);}return {divergenceRMS:Math.sqrt(sum/(d.length/4)),peakVelocity:max,energy:energy/(d.length/4),finite};}
 pixels(){const g=this.gl,bytes=new Uint8Array(this.canvas.width*this.canvas.height*4);g.bindFramebuffer(g.FRAMEBUFFER,null);g.readPixels(0,0,this.canvas.width,this.canvas.height,g.RGBA,g.UNSIGNED_BYTE,bytes);return bytes;}
 async png(width=3840){const old=[this.canvas.width,this.canvas.height];this.resize(width,width*9/16);this.draw();try{return await new Promise((resolve,reject)=>this.canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG capture failed')),'image/png'));}finally{this.resize(...old);this.draw();}}
 dispose(){const g=this.gl;for(const r of this.resources){g.deleteTexture(r.texture);g.deleteFramebuffer(r.fbo);}Object.values(this.programs).forEach(p=>g.deleteProgram(p.program));g.deleteVertexArray(this.vao);}
}
