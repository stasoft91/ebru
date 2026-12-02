// Offline exports prioritize material detail over interactive speed.
export function exportBathOptions(width,{draft=width===640}={}){
 return {width,height:width*9/16,draft,
  flowWidth:draft?128:1024,mapWidth:draft?640:3840,paintWidth:draft?960:3840,
  diffusionIterations:draft?5:48,projectionIterations:draft?32:96};
}
