// Port only serves the packed player and an input stream on IPv4 loopback.
// The UDP socket exists for the lifetime of the opt-in EventSource clients.
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const host='127.0.0.1';
const playerUrl=new URL('../dist/Carbon-Port.html',import.meta.url);
const bundle=Buffer.from('#bundle\0');
const address=/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;

// Accept a small, unambiguous OSC profile. A malformed component invalidates
// the whole datagram before the first event can touch a performance.
export function decodeOsc(packet){
  if(!Buffer.isBuffer(packet)||packet.length>4096||packet.length%4)return [];
  const events=[];
  function read(data,depth){
    if(data.length<8)return false;
    if(data.subarray(0,8).equals(bundle)){
      if(depth>=4||data.length<20||data.readBigUInt64BE(8)!==1n)return false;
      for(let pos=16;pos<data.length;){
        const size=data.readUInt32BE(pos);
        pos+=4;
        if(!size||size%4||size>data.length-pos||!read(data.subarray(pos,pos+size),depth+1))
          return false;
        pos+=size;
      }
      return true;
    }
    const end=data.indexOf(0);
    if(end<2||end>64||events.length>=32)return false;
    const path=data.toString('latin1',0,end);
    if(!address.test(path))return false;
    const tags=(end+4)&~3;
    for(let i=end;i<tags;i++)if(data[i]!==0)return false;
    if(data[tags]!==44||data[tags+2]!==0||data[tags+3]!==0)return false;
    const type=String.fromCharCode(data[tags+1]);
    let value;
    if((type==='i'||type==='f')&&data.length===tags+8)
      value=type==='i'?data.readInt32BE(tags+4):data.readFloatBE(tags+4);
    else if((type==='T'||type==='F')&&data.length===tags+4)
      value=Number(type==='T');
    else return false;
    if(!Number.isFinite(value))return false;
    events.push({path,value:Math.max(0,Math.min(1,value))});
    return true;
  }
  return read(packet,0)?events:[];
}

// Drop excess datagrams as units. Bound parser work separately so malformed
// input cannot consume the valid-message budget, or build up a playback queue.
export function createOscGate(now=()=>performance.now()){
  let last=now(),packets=128,controls=64;
  return packet=>{
    const time=now(),elapsed=Math.max(0,time-last)/1000;
    last=time;
    packets=Math.min(128,packets+elapsed*512);
    controls=Math.min(64,controls+elapsed*256);
    if(packets<1||controls<1)return [];
    packets--;
    const events=decodeOsc(packet);
    if(events.length>controls)return [];
    controls-=events.length;
    return events;
  };
}

function port(n){
  if(!Number.isInteger(n)||n<0||n>65535)throw Error('Use an integer port from 0 to 65535');
  return n;
}

export async function startBridge({http=8088,udp=9000,player=readFileSync(playerUrl)}={}){
  port(http);
  port(udp);
  const clients=new Set();
  let socket,udpPort=0,origin,closing;
  function release(){
    const retired=socket;
    socket=undefined;
    udpPort=0;
    retired?.close();
  }
  function ready(client){
    client.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8'});
    client.write('event: ready\ndata: '+JSON.stringify({udpPort})+'\n\n');
  }
  function subscribe(client){
    if(clients.size>=4){client.writeHead(503).end();return;}
    clients.add(client);
    client.once('close',()=>{
      if(clients.delete(client)&&clients.size===0)release();
    });
    if(socket){
      if(udpPort)ready(client);
      return;
    }
    const receiver=socket=createSocket('udp4');
    const accept=createOscGate();
    receiver.on('error',()=>{
      if(socket!==receiver)return;
      for(const res of clients){
        if(!res.headersSent)res.writeHead(503);
        res.end();
      }
      clients.clear();
      release();
    });
    receiver.on('message',(data,peer)=>{
      if(socket!==receiver||peer.address!==host)return;
      const events=accept(data);
      if(!events.length)return;
      const chunk=events.map(event=>'data: '+JSON.stringify(event)+'\n\n').join('');
      // A stalled tab must not hold an unbounded queue of old gestures.
      for(const res of clients)if(!res.write(chunk))res.destroy();
    });
    receiver.bind({port:udp,address:host,exclusive:true},()=>{
      if(socket!==receiver)return;
      udpPort=receiver.address().port;
      for(const res of clients)ready(res);
    });
  }

  const server=createServer({maxHeaderSize:8192,headersTimeout:5000,requestTimeout:10000},(req,res)=>{
    const {headers,method,url}=req;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
    if(closing||req.socket.remoteAddress!==host||'http://'+headers.host!==origin||
       (headers.origin!==undefined&&headers.origin!==origin)){
      res.writeHead(403).end();return;
    }
    if(method!=='GET'){res.writeHead(405,{Allow:'GET'}).end();return;}
    if(url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(player);
      return;
    }
    if(url!=='/osc'){res.writeHead(404).end();return;}
    // Chromium can omit Origin on same-origin GET requests. In that case
    // require its protected fetch metadata rather than trusting Referer.
    const site=headers['sec-fetch-site'];
    if(headers.accept!=='text/event-stream'||
       (site!==undefined?site!=='same-origin':headers.origin!==origin)){
      res.writeHead(403).end();return;
    }
    subscribe(res);
  });
  server.maxConnections=16;
  server.listen(http,host);
  await once(server,'listening');
  origin=new URL('http://'+host+':'+server.address().port).origin;
  return {
    origin,
    get udpPort(){return udpPort;},
    close(){
      if(!closing){
        closing=new Promise(resolve=>server.close(resolve));
        clients.clear();
        release();
        server.closeAllConnections();
      }
      return closing;
    }
  };
}

async function main(args){
  const options={};
  const player=args[0]==='--live'?'Live':args[0]==='--cinema'?'Cinema':args[0]==='--duplex'?'Duplex':args[0]==='--longplay'?'Longplay':args[0]==='--trace'?'Trace':'Port';
  if(player!=='Port'){
    args.shift();
    options.player=readFileSync(new URL('../dist/Carbon-'+player+'.html',import.meta.url));
  }
  for(let i=0;i<args.length;i+=2){
    const flag=args[i],value=args[i+1];
    if(!['--http','--udp'].includes(flag)||!/^\d+$/.test(value??''))
      throw Error('Usage: node tools/port-osc.mjs [--trace|--longplay|--duplex|--cinema|--live] [--http 8088] [--udp 9000]');
    options[flag.slice(2)]=port(Number(value));
  }
  const bridge=await startBridge(options);
  console.log('Conductor '+player+' · '+bridge.origin+'/');
  console.log('Enable OSC in I/O to listen on UDP '+host+':'+((options.udp??9000)||'auto'));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>bridge.close());
}

if(import.meta.main)main(process.argv.slice(2)).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});
