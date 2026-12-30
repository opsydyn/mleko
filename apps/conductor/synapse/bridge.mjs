// Local, read-only stream. Only explicit fields from stdin are published.
// No browser write endpoint, remote hosts, third-party scripts or telemetry.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {Timeline,bytes} from './model.mjs';
const port=Number(process.env.PORT??8766);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Choose a port from 1 to 65535');
const host='127.0.0.1:'+port, origin='http://'+host;
const html=readFileSync(new URL('../dist/Synapse.html',import.meta.url));
const timeline=new Timeline(),clients=new Set();
let size=0;
function send(res,chunk){
  if(res.writableLength>bytes){clients.delete(res);res.destroy();return}
  res.write(chunk);
}
const encode=r=>'data: '+JSON.stringify(r)+'\n\n';
const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
  if(req.method!=='GET'||req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin||
      req.headers['sec-fetch-site']==='cross-site'){res.writeHead(403);res.end();return}
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return}
  if(req.url!=='/events'){res.writeHead(404);res.end();return}
  if(clients.size>=8){res.writeHead(503);res.end();return}
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8'});
  res.write(': connected\n\n');
  clients.add(res);res.on('close',()=>clients.delete(res));
  for(const row of timeline.rows)send(res,encode(row));
});
server.listen(port,'127.0.0.1',()=>console.error('Synapse listening on '+origin));
let line=0;
const input=createInterface({input:process.stdin,crlfDelay:Infinity});
input.on('line',s=>{
  line++;
  if(!s.trim())return;
  try{
    if(Buffer.byteLength(s)>4096)throw Error('Event exceeds 4096 bytes');
    size+=Buffer.byteLength(s)+1;
    if(size>bytes){input.close();throw Error('Trace limit reached')}
    const row=timeline.add(JSON.parse(s));
    for(const res of clients)send(res,encode(row));
  }catch(e){console.error('Skipped line '+line+' · '+(e instanceof SyntaxError?'Invalid JSON':e.message))}
});
