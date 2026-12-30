// Blood validates the whole draft. Only locate individual tokens on
// accepted source, so edits preserve comments, spacing and identifiers.
export function restSyntax(source) {
  const tokens=[], spans={}, parts=[];
  const lexer=/#[^\r\n]*|"(?:[^"\\]|\\.)*"|\s+|[a-zA-Z_]\w*|\d+(?:\.\d+)?|./gu;
  for (const m of source.matchAll(lexer)) {
    const text=m[0], start=m.index, end=start+text.length;
    let kind='';
    if(text[0]==='#')kind='comment';
    else if(text[0]==='"' || /^(?:\d|auto$|all$|accent$|kick$|snare$)/.test(text))kind='value';
    else if(/^(beat|s|bpm|Track)$/.test(text))kind='unit';
    else if(/^(score|source|local|styles|grid|rest|listen|anticipate|gap|answer)$/.test(text))kind='verb';
    else if(/^\w/.test(text))kind='key';
    if(kind!=='comment' && !/^\s/.test(text))tokens.push({text,start,end});
    parts.push({text,kind});
  }
  let depth=0,inside=false;
  for(let i=0;i<tokens.length;i++){
    const word=tokens[i].text;
    if(word==='{')depth++;
    if(word==='}'){if(depth===2) inside=false;depth--;}
    if(depth===1 && word==='rest' && tokens[i+1]?.text==='(')inside=true;
    if(inside && tokens[i+1]?.text===':' && tokens[i+2])
      spans[word]=tokens[i+2];
  }
  return {parts,spans};
}

export function installRestEditor($,engine,example,current,apply) {
  const dialog=$('studio'),code=$('code'),highlight=$('highlight'), controls={};
  const undo=[],redo=[];
  let tokens, draft, message, last, importId=0;
  const props=[
    'Pattern',['band','Listen for',['all','kick','snare','accent']],
    ['cycle','Cycle · beats',1,16,1],['step','Subdivision · beats',[1,.5,.25]],
    ['history','Past cycles',2,8,1],['threshold','Confidence floor',.5,1,.01],
    'Movement',['over','Lead · beats',.125,8,.125],['tension','Tension',0,1,.05],
    ['hold','Hold · beats',.125,8,.125],['depth','Depth',0,1,.05],
    'Answer',['length','Slice · beats',.125,2,.125],['gain','Gain',0,1,.05],
    ['release','Ripple · beats',.125,8,.125]
  ];
  for(const row of props){
    if(typeof row==='string'){
      const h=document.createElement('h3');h.textContent=row;$('settings').append(h);continue;
    }
    const [key,label,min,max,step]=row, menu=Array.isArray(min);
    const box=document.createElement('label');
    const field=controls[key]=document.createElement(menu?'select':'input');
    field.id='param-'+key;
    if(menu)for(const value of min)field.add(new Option(String(value).replace(/^./,s=>s.toUpperCase()),value));
    else Object.assign(field,{type:'number',min,max,step});
    box.append(label,field);$('settings').append(box);
    field.onchange=()=>{
      if(!draft?.ok || field.disabled)return;
      const slot=tokens.spans[key];
      const value=menu?field.value:String(field.valueAsNumber);
      const next=code.value.slice(0,slot.start)+value+code.value.slice(slot.end);
      const check=validate(next);
      if(!check.ok){
        field.value=draft.rest[key];
        field.setCustomValidity(check.message);field.reportValidity();
        return;
      }
      edit(next);
    };
    field.oninput=()=>field.setCustomValidity('');
    field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();field.blur();}};
  }
  function validate(value){
    if(value.length>16384)return {ok:false,message:'Use a Rest score up to 16 KiB.'};
    const checked=engine.check(value,{archiveOnly:true});
    if(!checked.ok)return checked;
    if(!checked.rest || checked.milk || checked.swarm || checked.routes || checked.weave || checked.imports?.length)
      return {ok:false,message:'Choose a self-contained Rest score with a local Track.'};
    return checked;
  }
  function sync(){
    highlight.scrollLeft=code.scrollLeft;
    highlight.scrollTop=code.scrollTop;
  }
  function render(){
    const value=code.value;
    tokens=restSyntax(value);draft=validate(value);
    const fragment=document.createDocumentFragment();
    for(const part of tokens.parts){
      if(!part.kind)fragment.append(part.text);
      else {
        const el=document.createElement('span');
        el.className=part.kind;el.textContent=part.text;fragment.append(el);
      }
    }
    highlight.replaceChildren(fragment,'\n');sync();
    for(const [k,el] of Object.entries(controls)){
      el.setCustomValidity('');
      el.disabled=!draft.ok||!Object.hasOwn(tokens.spans,k);
      if(!el.disabled)el.value=draft.rest[k];
    }
    $('studio').classList.toggle('invalid',!draft.ok);
    $('save').disabled=$('apply').disabled=!draft.ok;
    $('back').disabled=!undo.length;$('forward').disabled=!redo.length;
    $('diagnostic').textContent=draft.ok?'Checked · Blood':'Check score';
    message=draft.ok?'Edit the controls or the source. Changing the pattern or grid clears armed fills.':
      (draft.line?'Line '+draft.line+', column '+draft.column+' · ':'')+draft.message;
    $('message').textContent=message;
  }
  function edit(text,record=true){
    if(text!==last && record){undo.push(last);if(undo.length>80)undo.shift();redo.length=0;}
    last=text;
    if(code.value!==text)code.value=text;
    render();
  }
  function open(){
    if(dialog.open)return;
    // close is dispatched asynchronously and can arrive after a second
    // drop has already reopened the editor. Invalidate old reads here.
    importId++;
    dialog.showModal();dialog.scrollTop=0;
    undo.length=redo.length=0;
    edit(current(),false);
  }
  async function openFile(file){
    if(!file)return;
    open();
    const id=++importId;
    try{
      if(file.size>16384)throw Error('Use a Rest score up to 16 KiB.');
      const text=await file.text();
      if(dialog.open && id===importId)edit(text);
    }catch(e){if(dialog.open && id===importId)$('message').textContent=e.message;}
  }
  code.onscroll=sync;
  code.oninput=()=>edit(code.value);
  code.onkeydown=e=>{
    if(!(e.ctrlKey || e.metaKey))return;
    if(e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'forward':'back').click();}
    if(e.key==='Enter'){e.preventDefault();$('apply').click();}
  };
  $('back').onclick=()=>{if(undo.length){redo.push(last);edit(undo.pop(),false);}};
  $('forward').onclick=()=>{if(redo.length){undo.push(last);edit(redo.pop(),false);}};
  $('close').onclick=()=>dialog.close();
  $('edit').onclick=open;
  $('import').onclick=()=>$('scoreFile').click();
  $('scoreFile').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};
  $('reset').onclick=()=>edit(example);
  $('apply').onclick=()=>{
    if(!draft.ok)return;
    try{apply(code.value,draft);dialog.close();}
    catch(e){$('message').textContent=e.message;}
  };
  $('save').onclick=()=>{
    if(!draft.ok)return;
    const link=document.createElement('a');
    link.download=(draft.title.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,64)||'Rest')+'.mleko';
    link.href=URL.createObjectURL(new Blob([code.value],{type:'text/plain'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  };
  return {openFile};
}
