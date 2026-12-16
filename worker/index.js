async function feedback(request,env){
  if(request.method!=='POST')return new Response(null,{status:405});
  if(request.headers.get('Sec-Fetch-Site')==='cross-site')return new Response(null,{status:403});
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return new Response(null,{status:415});
  if(Number(request.headers.get('Content-Length'))>16384)return new Response(null,{status:413});
  const data=await request.json().catch(()=>null);
  const message=typeof data?.message==='string'?data.message.trim():'';
  const email=typeof data?.email==='string'?data.email.trim():'';
  if(!message || message.length>2000 || email.length>254 || (email && !/^[^@\s]+@[^@\s]+$/.test(email)))
    return Response.json({ok:false},{status:400});
  try{
    const result=await env.DB.prepare('INSERT INTO feedback(message,email) VALUES (?,?)').bind(message,email||null).run();
    if(result.success)return Response.json({ok:true},{status:201});
  }catch{}
  return Response.json({ok:false},{status:503});
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/api/feedback')return feedback(request,env);
    const entry=assets[path==='/'?'/index.html':path];
    if(!entry)return new Response('Not found',{status:404});
    if(!['HEAD','GET'].includes(request.method))return new Response(null,{status:405});
    const [type,content]=entry;
    const bytes=Uint8Array.from(atob(content),s=>s.charCodeAt(0));
    const headers={'Content-Type':type+(type.startsWith('text/')?'; charset=utf-8':''),'Cache-Control':path.startsWith('/assets/')?'private, max-age=86400':'no-cache'};
    if(type==='audio/mpeg'){
      headers['Accept-Ranges']='bytes';
      const range=/^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range')||'');
      if(range){
        const start=Number(range[1]), end=Math.min(Number(range[2]||bytes.length-1),bytes.length-1);
        if(start>end)return new Response(null,{status:416});
        headers['Content-Range']='bytes '+start+'-'+end+'/'+bytes.length;
        return new Response(bytes.slice(start,end+1),{status:206,headers});
      }
    }
    return new Response(request.method==='HEAD'?null:bytes,{headers});
  }
};
