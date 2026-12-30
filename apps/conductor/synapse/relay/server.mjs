import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {Relay} from './session.mjs';
import {provider} from './providers.mjs';

export function serve(adapters,port=8767){
  const relay=new Relay(adapters);
  return consoleServer(relay,port,'Relay',()=>{for(const w of relay.workers.values())relay.clear(w)});
}
export function consoleServer(relay,port,name,close,takes){
  const html=readFileSync(new URL('../../dist/Synapse-'+name+'.html',import.meta.url));
  const token=randomBytes(32).toString('hex');
  const worklet=takes?'session-worklet.js':name==='Touch'?'touch-worklet.js':null;
  const script=worklet&&readFileSync(new URL('../../dist/'+worklet,import.meta.url));
  const server=createServer(async(req,res)=>{
    const origin='http://127.0.0.1:'+server.address().port;
    function send(code,data){
      res.writeHead(code,{'Content-Type':'application/json'});
      res.end(JSON.stringify(data));
    }
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src "+(worklet?"'self' ":"")+"'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if(req.headers.host!==origin.slice(7)||req.headers.origin&&req.headers.origin!==origin||
      req.headers['sec-fetch-site']==='cross-site')return send(403);
    if(worklet&&req.method==='GET'&&req.url==='/'+worklet){
      res.writeHead(200,{'Content-Type':'text/javascript'});
      res.end(script);return;
    }
    if(req.method==='GET'&&req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;
    }
    if(req.headers.authorization!=='Bearer '+token)return send(401);
    if(takes&&req.url.startsWith('/takes')){
      try{if(await takes(req,res))return}catch{return send(500,{error:'Take archive unavailable'})}
    }
    if(relay.library&&req.method==='GET'&&req.url==='/memories'){
      try{return send(200,relay.library.list())}catch{return send(503)}
    }
    const match=/^\/state\?from=(\d{1,5})$/.exec(req.url);
    if(req.method==='GET'&&match)return send(200,relay.snapshot(Number(match[1])));
    if(req.url!=='/command'||req.method!=='POST'||req.headers.origin!==origin||
        req.headers['content-type']!=='application/json')return send(403);
    try{
      const chunks=[];let size=0;
      for await(const part of req){
        size+=part.length;
        if(size>65536)return send(413);
        chunks.push(part);
      }
      relay.command(JSON.parse(Buffer.concat(chunks).toString()));
      send(200,{ok:true});
    }catch{send(409,{error:'Command rejected. Check agent state and try again.'})}
  });
  server.listen(port,'127.0.0.1',()=>console.error('Private '+name+' URL  http://127.0.0.1:'+server.address().port+'/#'+token));
  server.on('close',close);
  return server;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const config=process.argv[2]??new URL('./local.json',import.meta.url);
  // Only the operator can opt into loading trusted adapter code.
  const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
    JSON.parse(readFileSync(config,'utf8')).map(provider);
  serve(agents,Number(process.env.PORT??8767));
}
