// Consume only public lifecycle metadata from codex exec --json.
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
const tools=new Map([['command_execution','Command'],['mcp_tool_call','MCP tool'],
  ['web_search','Search'],['file_change','File change'],['collab_tool_call','Collaboration']]);
export function adapter(emit){
  let started=false,closed=false;
  const send=(type,summary)=>emit({agent:'Codex',type,summary});
  return e=>{
    if(closed)return;
    if(e?.type==='turn.started'&&!started){
      started=true;
      send('spawn','Turn started');
      send('think','Working');
    }
    if(!started)return;
    const label=tools.get(e?.item?.type);
    if(label&&e.type==='item.started')send('tool',label);
    if(label&&e.type==='item.completed'){
      const failed=['failed','declined'].includes(e.item.status)||!!e.item.exit_code||!!e.item.error;
      send(failed?'error':'result',label+(failed?' failed':' finished'));
    }
    if(e?.type==='turn.completed'||e?.type==='turn.failed'){
      closed=true;
      if(e.type==='turn.failed')send('error','Turn failed');
      else send('complete','Turn complete');
    }
  };
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  let start,index=0;
  const replay=process.argv.includes('--replay');
  const accept=adapter(event=>{
    start??=performance.now();
    const at=replay?index++*800:Math.floor(performance.now()-start);
    console.log(JSON.stringify({at,...event}));
  });
  for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
    let event;
    try{event=JSON.parse(line)}catch{continue}
    accept(event);
  }
}
