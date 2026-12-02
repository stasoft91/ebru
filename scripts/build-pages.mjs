import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root=new URL('../',import.meta.url);
const files=[
  ['editor.html','index.html'],
  ['third-party-notices.html'],
  ...['analysis-worker.js','app.js','export.js','preview.js','project.js','style.css','wave.js'].map(name=>['src/editor/'+name]),
  ...['engine.js','ground.js','performance.js','quality.js','shaders.js'].map(name=>['src/bath/'+name]),
  ['node_modules/mediabunny/dist/bundles/mediabunny.min.mjs','src/editor/vendor/mediabunny.mjs'],
  ['node_modules/mediabunny/LICENSE','src/editor/vendor/mediabunny-LICENSE']
];
for(const [from,to=from] of files){
  const dest=new URL('dist/pages/'+to,root);
  await mkdir(new URL('.',dest),{recursive:true});
  await copyFile(new URL(from,root),dest);
}
console.log('GitHub Pages artifact: '+fileURLToPath(new URL('dist/pages/',root)));
