// Optional offline agents. Use only the report appended by Reference.
export function suggest(report,p){
  const output=[];
  for(const line of report.split('\n')){
    const match=/^(\[[a-f0-9]{8}-F[1-6]\]) (Crest|Stereo|Low band|Mid band|High band) A .*? · A−B (-?\d+\.\d+)/.exec(line);
    if(!match)continue;
    const [,id,metric]=match,d=Number(match[3]);
    let hz=1000,gain=0,ratio=1,width=100,why;
    if(metric==='Crest'&&d>=1&&p.ratio>1){
      ratio=Math.min(p.ratio,1.5);
      why='Higher crest factor. Check whether gentle compression costs too much attack.';
    }else if(metric==='Stereo'&&Math.abs(d)>=2&&p.width){
      width-=Math.sign(d)*Math.min(p.width,10,Math.round(Math.abs(d)));
      why='Different side energy. Check the image in stereo and listen for losses in mono.';
    }else if(metric.endsWith('band')&&Math.abs(d)>=1&&p.eq){
      hz={'Low band':100,'Mid band':1000,'High band':6000}[metric];
      gain=-Math.sign(d)*Math.min(p.eq,2,Math.ceil(Math.abs(d)/4)*.5);
      why=metric+' energy differs. Check whether a small bell improves balance or colours the mix.';
    }else continue;
    const section=/ · section (\w+)/.exec(line)?.[1];
    const amount=p.automation?.[section];
    if(p.automation&&!amount)continue;
    output.push(why,'PATCH '+id+' eq '+hz+' '+gain+' comp -18 '+ratio+' width '+width+(amount?' section '+section+' amount '+Math.min(80,amount):''));
  }
  return output.join('\n')||'No supported gap warrants a suggestion under these limits.';
}
export default ['Planner','Balance','Image','Monitor','Studio'].map(name=>({
  name,label:'Local rules · offline',
  step({phase,prompt}){
    if(phase==='Plan')return prompt.includes('Adapt to previous work.')?'{"finish":true}':
      JSON.stringify({tasks:[{slot:2,instruction:'Check measured differences.',after:[]}]});
    const encoded=prompt.split('\n').findLast(line=>line.startsWith('"Reference v1 · '));
    const limits=/gain ±(\d+) dB, compressor threshold -48 to -6 dBFS, ratio 1–(\d+), width (\d+)–/.exec(prompt.split('\n').at(-1));
    if(!encoded||!limits)return 'Attach the reviewed report to enable local suggestions.';
    const caps=/Section limits (\{[^\n]+\})$/.exec(prompt);
    return suggest(JSON.parse(encoded),{automation:caps?JSON.parse(caps[1]):null,eq:+limits[1],ratio:+limits[2],width:100-limits[3]});
  }
}));
