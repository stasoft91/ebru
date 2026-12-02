import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root=new URL('../',import.meta.url);
const files=[
  ['editor.html','index.html'],
  ['third-party-notices.html'],
  ...['analysis-worker.js','beat-tracker.js','app.js','export.js','preview.js','project.js','style.css','wave.js'].map(name=>['src/editor/'+name]),
  ...['engine.js','ground.js','performance.js','quality.js','shaders.js'].map(name=>['src/bath/'+name]),
  ['node_modules/mediabunny/dist/bundles/mediabunny.min.mjs','src/editor/vendor/mediabunny.mjs'],
  ['node_modules/mediabunny/LICENSE','src/editor/vendor/mediabunny-LICENSE'],
  ...['ort.wasm.bundle.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'].map(
    name=>['node_modules/onnxruntime-web/dist/'+name,'src/editor/vendor/'+name]),
  ...['beat-this-small0.onnx','BEAT-THIS-LICENSE','ONNX-RUNTIME-LICENSE','ONNX-RUNTIME-THIRD-PARTY-NOTICES'].map(
    name=>['models/'+name])
];
for(const [from,to=from] of files){
  const dest=new URL('dist/pages/'+to,root);
  await mkdir(new URL('.',dest),{recursive:true});
  await copyFile(new URL(from,root),dest);
}
console.log('GitHub Pages artifact: '+fileURLToPath(new URL('dist/pages/',root)));
