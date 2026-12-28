// Agent replies are data. Accept a single bounded tuple per current finding.
export function instructions(p){
  return '\nIf justified, propose a reversible mix adjustment on a separate line exactly like PATCH [12345678-F1] eq 1000 -1.5 comp -18 2 width 105. '+
    'Use the real bracketed ID, one proposal per finding. EQ centre 40–16000 Hz, gain ±'+p.eq+
    ' dB, compressor threshold -48 to -6 dBFS, ratio 1–'+p.ratio+', width '+(100-p.width)+'–'+(100+p.width)+
    ' percent. Neutral values are 0 dB, ratio 1, width 100. Explain the tradeoff separately. Only the listener can approve.';
}
export function proposals(output,rows,p){
  const result=new Map();
  for(const line of (output??'').split(/\r?\n/)){
    const m=/^PATCH \[([a-f0-9]{8}-F[1-6])\] eq (\d{2,5}) (-?\d(?:\.\d{1,2})?) comp (-\d{1,2}) (\d(?:\.\d{1,2})?) width (\d{2,3})$/.exec(line.trim());
    if(!m||!rows.some(f=>f.id===m[1]))continue;
    const [,id]=m,[hz,gain,threshold,ratio,width]=m.slice(2).map(Number);
    if(result.has(id)){result.set(id,null);continue}
    const valid=hz>=40&&hz<=16000&&Math.abs(gain)<=p.eq&&threshold>=-48&&threshold<=-6&&
      ratio>=1&&ratio<=p.ratio&&Math.abs(width-100)<=p.width&&(gain!==0||ratio!==1||width!==100);
    result.set(id,valid?{id,hz,gain,threshold,ratio,width}:null);
  }
  return [...result.values()].filter(Boolean);
}
