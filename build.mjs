import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync} from 'node:fs';
import {extname} from 'node:path';
const mime={'.css':'text/css','.html':'text/html','.js':'text/javascript','.svg':'image/svg+xml','.woff':'font/woff','.mp3':'audio/mpeg','.webp':'image/webp','.txt':'text/plain'};
const files={};
for(const path of readdirSync('docs',{recursive:true})){
  const type=mime[extname(path)];
  if(type)files['/'+path]=[type,readFileSync('docs/'+path,'base64')];
}
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
writeFileSync('dist/server/index.js','const assets='+JSON.stringify(files)+';\n'+readFileSync('worker/index.js','utf8'));
