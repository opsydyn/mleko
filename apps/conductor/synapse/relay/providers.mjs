// Configuration lives in trusted Node code. The browser never supplies a URL,
// credential, process command, model name or module path.
export const phases=['Outline','Draft','Final'];
const instructions=[
  'List the deliverable and acceptance criteria in at most five short bullets. Return only this public outline.',
  'Produce the requested deliverable. Use the outline as reference.',
  'Check the draft against the request, correct any mistakes and return just the final deliverable.'
];
export function provider({name,kind,model,url,keyEnv}){
  const defaults={agent:null,openai:'https://api.openai.com/v1/chat/completions',
    anthropic:'https://api.anthropic.com/v1/messages',ollama:'http://127.0.0.1:11434/api/chat'};
  if(!Object.hasOwn(defaults,kind)||typeof model!=='string'||!model.trim())throw Error('Choose a supported provider and model');
  const endpoint=new URL(url??defaults[kind]);
  if(endpoint.username||endpoint.password||endpoint.search||endpoint.hash||
    !(endpoint.protocol==='https:'||endpoint.protocol==='http:'&&['127.0.0.1','[::1]','localhost'].includes(endpoint.hostname)))
    throw Error('Use HTTPS or loopback HTTP without embedded secrets');
  const key=keyEnv?process.env[keyEnv]:null;
  if(keyEnv&&!key)throw Error('Missing environment variable '+keyEnv);
  return {name,label:kind+' · '+model+' · '+endpoint.host,async step({id,phase,prompt,outputs,signal,progress,ensemble=false}){
    const headers={'content-type':'application/json'};
    const turns=[{role:'user',content:ensemble?prompt:prompt+'\n\n'+instructions[0]}];
    for(const [index,content] of outputs.entries()){
      turns.push({role:'assistant',content},{role:'user',content:instructions[index+1]});
    }
    const body=kind==='agent'?{id,phase,model,prompt,outputs}:{model,messages:turns,stream:false};
    if(kind==='anthropic'){
      headers['anthropic-version']='2023-06-01';
      if(key)headers['x-api-key']=key;
      body.max_tokens=4096;
    }else if(key)headers.authorization='Bearer '+key;
    if(kind==='ollama')body.options={num_predict:4096};
    const res=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(body),signal,redirect:'error'});
    if(!res.ok){await res.body?.cancel();throw Error('Provider request failed')}
    if(kind==='agent')return readAgent(res.body,progress);
    const buffers=[];
    let size=0;
    for await(const chunk of res.body){
      size+=chunk.length;
      if(size>1048576)throw Error('Response too large');
      buffers.push(chunk);
    }
    const data=JSON.parse(Buffer.concat(buffers).toString());
    if(kind==='anthropic'&&data.stop_reason==='end_turn')
      return data.content.filter(c=>c.type==='text').map(c=>c.text).join('\n');
    if(kind==='ollama'&&data.done&&(!data.done_reason||data.done_reason==='stop'))return data.message.content;
    if(kind==='openai'&&data.choices?.[0]?.finish_reason==='stop')return data.choices[0].message.content;
    throw Error('Incomplete response');
  }};
}

// Language-neutral step protocol. An agent streams fractions and exactly
// one terminal text record. Never evaluate responses as control messages.
export async function readAgent(stream,progress){
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let pending='',size=0,result;
  function record(line){
    if(!line.trim())return;
    if(result!==undefined)throw Error('Unexpected extra output');
    const row=JSON.parse(line);
    if(row.type==='progress'&&Number.isFinite(row.value)&&row.value>=0&&row.value<=1)progress(row.value);
    else if(row.type==='result'&&typeof row.text==='string')result=row.text;
    else throw Error('Invalid agent record');
  }
  for await(const chunk of stream){
    size+=chunk.length;
    if(size>1048576)throw Error('Response too large');
    pending+=decoder.decode(chunk,{stream:true});
    const lines=pending.split('\n');
    pending=lines.pop();
    for(const line of lines)record(line);
  }
  record(pending+decoder.decode());
  if(!result)throw Error('Missing agent output');
  return result;
}
