import worker from './dist/server/index.js';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new DatabaseSync(':memory:');
db.exec(readFileSync('drizzle/0000_feedback.sql','utf8'));
const DB={prepare:sql=>({bind:(...args)=>({run:()=>({success:db.prepare(sql).run(...args).changes===1})})})};
const get=(path,opts)=>worker.fetch(new Request('https://example.org'+path,opts),{DB});
const post=data=>get('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
assert.match(await (await get('/')).text(),/We listen/);
for(const path of ['/app.js','/style.css','/assets/rotary.webp','/assets/fonts/Fraunces_700Bold.woff'])assert.equal((await get(path)).status,200);
assert.equal((await get('/assets/hold.mp3',{headers:{Range:'bytes=0-2'}})).status,206);
assert.equal((await get('/api/feedback')).status,405);
for(const data of [{message:' '},{message:'sample',email:'oops'},{message:'a'.repeat(2001)}])assert.equal((await post(data)).status,400);
for(const email of ['', 'demo@example.org'])assert.equal((await post({message:'Website suggestion',email})).status,201);
assert.deepEqual(db.prepare('SELECT email FROM feedback ORDER BY id').all().map(r=>r.email),[null,'demo@example.org']);
const home=await (await get('/')).text();
assert.match(home,/id="how-it-works"[\s\S]*id="why-medixly"[\s\S]*id="faq"/);
assert.match(home,/href="#why-medixly"/);
for(const item of ['brand.html','brand.css','brand.js','medixly.svg','medixly-light.svg','icon.svg','mark-navy.svg']){
  const result=await get('/'+item);
  assert.equal(result.status,200);
  if(item.endsWith('.svg'))assert.match(result.headers.get('Content-Type'),/image\/svg/);
}
console.log('All tests passed');
