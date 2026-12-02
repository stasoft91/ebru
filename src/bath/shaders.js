export const vertex=`#version 300 es
precision highp float;out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const head=`#version 300 es
precision highp float;precision highp sampler2D;
in vec2 uv;out vec4 frag;
uniform sampler2D source,velocity,pressure,divergence,original,forwardMap,backwardMap,paint,map;
uniform vec2 texel;uniform float dt;
vec2 wall(vec2 p){return clamp(p,texel*.5,1.-texel*.5);}
vec2 flow(vec2 p){return vec2(texture(velocity,wall(p-vec2(texel.x*.5,0))).x,texture(velocity,wall(p-vec2(0,texel.y*.5))).y);}
vec2 trace(vec2 p,float step){vec2 v=flow(p)/vec2(1.77777778,1.);return clamp(p-step*flow(p-v*step*.5)/vec2(1.77777778,1.),vec2(0.),vec2(1.));}
`;
const pigment=`uniform vec3 dropColor;uniform float dropPigment;
vec4 material(vec2 p){vec4 m=texture(map,clamp(p,vec2(0.),vec2(1.)));vec4 base=texture(paint,clamp(m.xy,vec2(0.),vec2(1.)));float edge=max(fwidth(m.z),.00001);float a=smoothstep(.5-edge*.5,.5+edge*.5,m.z);return mix(base,vec4(dropColor,dropPigment),a);}
`;
export const shaders={
 copy:`void main(){frag=texture(source,uv);}`,
 identity:`void main(){frag=vec4(uv,0.,0.);}`,
 seed:`uniform sampler2D deposits;uniform int count;uniform vec3 baseColor;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){vec2 p=uv*vec2(1.77777778,1.);vec3 col=baseColor;float id=0.;
 for(int j=0;j<220;j++){int i=count-1-j;if(i<0)break;vec4 a=texelFetch(deposits,ivec2(i,0),0),b=texelFetch(deposits,ivec2(i,1),0),c=texelFetch(deposits,ivec2(i,2),0);vec2 d=p-a.xy;float theta=atan(d.y,d.x),r2=dot(d,d);float profile=1.+c.y*(.72*sin(3.*theta+c.x)+.28*cos(5.*theta-c.x*2.));float rr=a.z*profile;
 if(r2<rr*rr){col=b.rgb*c.z;id=a.w;break;}p=a.xy+d*sqrt(max(0.,1.-rr*rr/max(r2,1e-9)));}
 // Variation is attached to pigment coordinates, and is carried with the paint.
 float n=.60*noise(p*180.)+.26*noise(p*490.)+.14*noise(p*1100.);col*=.976+.048*n;
 frag=vec4(col,id);}`,
 advectVelocity:`void main(){vec2 px=uv+vec2(texel.x*.5,0),py=uv+vec2(0,texel.y*.5);vec2 a=trace(px,dt)-vec2(texel.x*.5,0),b=trace(py,dt)-vec2(0,texel.y*.5);frag=vec4(texture(source,wall(a)).x,texture(source,wall(b)).y,0.,0.);}`,
 diffuse:`uniform float viscosity;void main(){float h=texel.y,a=viscosity*dt/(h*h);vec2 sum=texture(source,wall(uv-vec2(texel.x,0))).xy+texture(source,wall(uv+vec2(texel.x,0))).xy+texture(source,wall(uv-vec2(0,texel.y))).xy+texture(source,wall(uv+vec2(0,texel.y))).xy;vec2 v=(texture(original,uv).xy+a*sum)/(1.+4.*a);frag=vec4(v,0.,0.);}`,
 force:`uniform vec2 toolPoint,toolVelocity;uniform float toolRadius,toolStrength,teeth,spacing,combAngle,dragLoss,alternate;
 vec2 coverage(vec2 p){vec2 d=p*vec2(1.77777778,1.)-toolPoint;vec2 across=vec2(cos(combAngle),sin(combAngle));float value=0.,signedValue=0.;for(int i=0;i<48;i++){if(float(i)>=teeth)break;vec2 q=d-across*(float(i)-(teeth-1.)*.5)*spacing;float w=exp(-dot(q,q)/(toolRadius*toolRadius));value+=w;signedValue+=w*(alternate>.5?(mod(float(i),2.)<.5?1.:-1.):1.);}return vec2(min(value,1.),signedValue/max(1.,value));}
 void main(){vec2 old=texture(source,uv).xy;vec2 wx=coverage(uv+vec2(texel.x*.5,0)),wy=coverage(uv+vec2(0,texel.y*.5));vec2 weight=vec2(wx.x,wy.x),target=toolVelocity*vec2(wx.y/max(wx.x,.000001),wy.y/max(wy.x,.000001));vec2 v=old*exp(-dt*dragLoss);v+=(target-v)*(1.-exp(-weight*toolStrength*dt));if(uv.x>1.-texel.x)v.x=0.;if(uv.y>1.-texel.y)v.y=0.;frag=vec4(v,0.,0.);}`,
 divergence:`void main(){vec2 v=texture(velocity,uv).xy;float left=uv.x<texel.x?0.:texture(velocity,uv-vec2(texel.x,0)).x;float bottom=uv.y<texel.y?0.:texture(velocity,uv-vec2(0,texel.y)).y;frag=vec4((v.x-left+v.y-bottom)/texel.y,0.,0.,0.);}`,
 pressure:`void main(){float sum=texture(source,wall(uv-vec2(texel.x,0))).r+texture(source,wall(uv+vec2(texel.x,0))).r+texture(source,wall(uv-vec2(0,texel.y))).r+texture(source,wall(uv+vec2(0,texel.y))).r;frag=vec4((sum-texel.y*texel.y*texture(divergence,uv).r)*.25,0.,0.,0.);}`,
 residual:`void main(){float center=texture(source,uv).r,sum=texture(source,wall(uv-vec2(texel.x,0))).r+texture(source,wall(uv+vec2(texel.x,0))).r+texture(source,wall(uv-vec2(0,texel.y))).r+texture(source,wall(uv+vec2(0,texel.y))).r;frag=vec4(texture(divergence,uv).r-(sum-4.*center)/(texel.y*texel.y),0.,0.,0.);}`,
 restrict:`uniform vec2 fineTexel;void main(){vec2 d=fineTexel*.5;float value=(texture(source,uv+vec2(-d.x,-d.y)).r+texture(source,uv+vec2(d.x,-d.y)).r+texture(source,uv+vec2(-d.x,d.y)).r+texture(source,uv+d).r)*.25;frag=vec4(value,0.,0.,0.);}`,
 prolong:`void main(){frag=vec4(texture(source,uv).r+texture(pressure,uv).r,0.,0.,0.);}`,
 project:`void main(){float center=texture(pressure,uv).r,right=texture(pressure,wall(uv+vec2(texel.x,0))).r,top=texture(pressure,wall(uv+vec2(0,texel.y))).r;vec2 v=texture(velocity,uv).xy-vec2(right-center,top-center)/texel.y;if(uv.x>1.-texel.x)v.x=0.;if(uv.y>1.-texel.y)v.y=0.;frag=vec4(v,0.,0.);}`,
 advectMap:`void main(){frag=texture(source,clamp(trace(uv,dt),vec2(0.),vec2(1.)));}`,
 correctMap:`void main(){vec4 o=texture(original,uv),b=texture(backwardMap,uv);frag=o+.5*(o-b);}`,
 advectCorrected:`uniform vec2 mapTexel;void main(){vec2 p=trace(uv,dt);vec4 corrected=texture(source,p);vec2 cell=(floor(p/mapTexel-.5)+.5)*mapTexel;vec4 a=texture(original,cell),c=texture(original,cell+vec2(mapTexel.x,0)),d=texture(original,cell+vec2(0,mapTexel.y)),e=texture(original,cell+mapTexel);frag=clamp(corrected,min(min(a,c),min(d,e)),max(max(a,c),max(d,e)));}`,

 deposit:`uniform vec2 point;uniform float areaIncrement,phase;
 void main(){vec2 d=(uv-point)*vec2(1.77777778,1.);float r2=dot(d,d),a=atan(d.y,d.x),shape=1.+.028*sin(3.*a+phase)+.012*cos(5.*a-phase);float area=areaIncrement*shape*shape/1.000464;
 if(r2<area){frag=vec4(uv,1.,0.);return;}
 vec2 q=point+d*sqrt(max(0.,1.-area/max(r2,1e-12)))/vec2(1.77777778,1.);frag=texture(source,clamp(q,vec2(0.),vec2(1.)));}`,
 bake:pigment+`void main(){frag=material(uv);}`,
 render:pigment+`uniform vec2 outputTexel;uniform float lighting,exposure;uniform vec4 camera;
 void main(){vec2 q=(uv-.5)/camera.z;float co=cos(camera.w),si=sin(camera.w);vec2 viewUV=mat2(co,-si,si,co)*q+.5+camera.xy;vec4 c=(material(viewUV+outputTexel*vec2(-.25,-.25))+material(viewUV+outputTexel*vec2(.25,-.25))+material(viewUV+outputTexel*vec2(-.25,.25))+material(viewUV+outputTexel*vec2(.25,.25)))*.25;
 // Almost flat wet film: broad illumination, not bevels or inflated droplets.
 float light=1.-lighting*.035+lighting*.035*uv.y;vec3 color=c.rgb*light;
 float reflection=lighting*.012*exp(-pow((uv.x+.18*uv.y-.8)/.31,2.));color=mix(color,vec3(.95,.98,1.),reflection);
 frag=vec4(clamp(color*exposure,0.,1.),1.);}`
};
export function fragment(name){return head+shaders[name];}
