// Deterministic pigment recipes. Tension and spreading values are effective
// artistic parameters, not laboratory measurements of a particular paint.
export const RECIPES={
 ember:{name:'Saffron · lacquer · midnight',colors:['#f0d894','#181c34','#c23c29','#ef7834','#f4bb32','#6c2854'],spread:[.88,.62,.75,.92,.82,.69]},
 nocturne:{name:'Midnight · cyan · hot pink',colors:['#dce8e7','#111a3d','#00afb4','#d42d77','#f2b52b','#6937a1'],spread:[.86,.63,.94,.76,.81,.7]},
 mint:{name:'Jade · ivory · copper',colors:['#f2e7cb','#173d3d','#43917f','#bd573b','#d9b250','#5f7b66'],spread:[.88,.64,.9,.75,.8,.71]},
 mineral:{name:'Prussian blue · vermilion · cream',colors:['#eee6cd','#10384a','#147e91','#d34431','#dfa936','#78374a'],spread:[.86,.63,.88,.69,.73,.82]},
 vivid:{name:'Cobalt · carmine · turquoise',colors:['#f1e8cf','#163b90','#00a5ad','#c52358','#e6b934','#eb6241'],spread:[.86,.68,.94,.72,.76,.81]},
 blue:{name:'Indigo · petrol · ivory',colors:['#e7e8dc','#102c43','#195c80','#339caa','#a3b8b2','#f5efd8'],spread:[.88,.62,.73,.92,.79,.84]}
};
export function random(seed){let s=seed>>>0;return ()=>{s+=0x6D2B79F5;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
export const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
export function makeGround(seed=84,recipe='mineral',style='stone'){
 const rand=random(seed),colors=RECIPES[recipe].colors,operations=[];
 // Scatter successive deposits across and beyond the frame. Older paint is
 // squeezed into veins; no isolated grid of identical motifs or RGB blending.
 const count=style==='clouds'?85:style==='rings'?115:style==='veins'?215:190;
 for(let i=0;i<count;i++){
  const pigment=i<115?[1,0,2,3,0,5,4,1,2][i%9]:[0,1,2,3,5,1,4][i%7];
  const radius=style==='clouds'?.13+rand()*.13:style==='veins'?.045+rand()*.075:(i<115?.075:.035)+rand()*(i<115?.075:.045);
  operations.push({x:-.12+rand()*2.02,y:-.10+rand()*1.20,radius,pigment,color:rgb(colors[pigment]),phase:rand()*Math.PI*2,irregularity:.035+rand()*.06,tone:.96+rand()*.07});
 }
 if(style==='rings')for(let j=0;j<7;j++){const x=.2+rand()*1.38,y=.18+rand()*.64,phase=rand()*6.28;for(let k=0;k<6;k++){const pigment=(j+k)%6;operations.push({x:x+k*.0015,y:y-k*.001,radius:.06*.87**k,pigment,color:rgb(colors[pigment]),phase,irregularity:.035,tone:1});}}
 return operations;
}
// Calibrated deposition kinetics, not a solved multiphase interface. Contact
// starts as a small footprint; area grows fastest first and settles smoothly.
export function dropDuration(radius,pigment,recipe,viscosity){
 return Math.max(.5,Math.min(1.2,(.44+3.2*radius)*(.65+.65*viscosity)/RECIPES[recipe].spread[pigment]));
}
export function dropAreaFraction(age,duration){
 if(age<0)return 0;const u=Math.max(0,Math.min(1,age/duration));
 return .006+.994*(1-(1-u)**3);
}
export function spreadRadius(age,radius,pigment,recipe,viscosity){
 return radius*Math.sqrt(dropAreaFraction(age,dropDuration(radius,pigment,recipe,viscosity)));
}
