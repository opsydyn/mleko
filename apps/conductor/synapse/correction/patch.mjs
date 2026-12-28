// Agent replies are data. Accept a single bounded tuple per current finding.
export function instructions(p,automation,precision){
  return (precision?'\nEach patch targets only the numbered mix phrase of its finding. Explain your recommendation for that specific phrase. Optionally supply a second single line like CURVE [12345678-F1] phrase 2 { eq { at 0 wet 10 at 100 wet 60 } dynamics { at 0 wet 40 at 100 wet 40 } width { at 0 wet 0 at 100 wet 0 } }. Use the real ID and mix phrase number. Each lane must run from 0 to 100 in increasing integer percentages with 2 to '+precision.points+' points. Respect the wet ceiling for the cited role.':'')+'\nIf justified, propose a reversible mix adjustment on a separate line exactly like PATCH [12345678-F1] eq 1000 -1.5 comp -18 2 width 105'+(automation?' section drop amount 80':'')+'. '+
    'Use the real bracketed ID, one proposal per finding. EQ centre 40–16000 Hz, gain ±'+p.eq+
    ' dB, compressor threshold -48 to -6 dBFS, ratio 1–'+p.ratio+', width '+(100-p.width)+'–'+(100+p.width)+
    ' percent. Neutral values are 0 dB, ratio 1, width 100. Explain the tradeoff separately. Only the listener can approve.'+
    (automation?' Use the exact section from the finding, and an integer amount from 1 to its ceiling. Omit disabled roles. Section limits '+JSON.stringify(automation):'');
}
export function proposals(output,rows,p,automation){
  const result=new Map();
  for(const line of (output??'').split(/\r?\n/)){
    const suffix=automation?/ section (intro|buildup|drop|breakdown|verse|chorus|cue) amount (\d{1,3})$/.exec(line.trim()):null;
    if(automation&&!suffix)continue;
    const m=/^PATCH \[([a-f0-9]{8}-F[1-6])\] eq (\d{2,5}) (-?\d(?:\.\d{1,2})?) comp (-\d{1,2}) (\d(?:\.\d{1,2})?) width (\d{2,3})$/.exec(suffix?line.trim().slice(0,suffix.index):line.trim());
    if(!m||!rows.some(f=>f.id===m[1]))continue;
    const [,id]=m,[hz,gain,threshold,ratio,width]=m.slice(2).map(Number);
    if(result.has(id)){result.set(id,null);continue}
    const valid=hz>=40&&hz<=16000&&Math.abs(gain)<=p.eq&&threshold>=-48&&threshold<=-6&&
      ratio>=1&&ratio<=p.ratio&&Math.abs(width-100)<=p.width&&(gain!==0||ratio!==1||width!==100);
    const patch={id,hz,gain,threshold,ratio,width};
    if(suffix){
      const role=suffix[1],amount=Number(suffix[2]);
      if(role!==rows.find(r=>r.id===id).role||!amount||amount>automation[role]){result.set(id,null);continue}
      patch.section=role;patch.amount=amount;
    }
    result.set(id,valid?patch:null);
  }
  return [...result.values()].filter(Boolean);
}
