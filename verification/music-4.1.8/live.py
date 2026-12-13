"""Replay the outlier on the real browser scheduler with repeating music."""
from pathlib import Path
import sys, subprocess, json

here=Path(__file__).resolve().parent
d,pack=map(Path,sys.argv[1:])
src=(here/'browser.mjs').read_text()
assert src.count('e*1600')==2
src=src.replace('e*1600','(e%480)*1600')
src=src[:src.index('  await page.exposeFunction')] + """
  await page.evaluate(async()=>{
    await window.dev.queue.onSubmittedWorkDone()
    window.mlekoGraph.reset()
    window.blocks=0
    window.clock=[]
    const queue=window.dev.queue, submit=queue.submit
    queue.submit=function(commands){
      const result=submit.call(this,commands)
      window.clock.push(document.timeline.currentTime)
      return result
    }
  })
  await page.getByRole('button',{name:'Resume',exact:true}).click()
  await page.waitForFunction(()=>window.clock.length>0)
  await page.waitForTimeout(30000)
  await page.getByRole('button',{name:'Pause',exact:true}).click()
  const result=await page.evaluate(async()=>{
    await window.dev.queue.onSubmittedWorkDone()
    const {tick,width,height}=window.mlekoGraph.stats()
    return {tick,width,height,blocks:window.blocks,visible:document.visibilityState,
      ...window.mlekoProbe.stats,ms:window.clock.slice(1).map((v,i)=>Math.round((v-window.clock[i])*10)/10)}
  })
  assert.equal(result.visible,'visible')
  assert.equal(result.fallback,false)
  assert.equal(result.width,w)
  assert.equal(result.height,h)
  assert.equal(result.tick,result.blocks)
  assert.equal(result.tick,result.ms.length+1)
  console.log(JSON.stringify({chrome:browser.version(),name:row.name,...result}))
}finally{await browser.close()}
"""
for w in [1920,3840]:
    cmd=['node','--input-type=module','-',d,pack,'8',str(w),'0']
    output=subprocess.check_output(cmd,input=src,text=True,cwd=here)
    row=json.loads(output)
    a=row['ms']
    assert sum(a)>29000
    print(w,len(a),sum(a),sum(v>=25 for v in a),max(a),flush=True)
    with (d/f'live-{w}.json').open('x') as f:
        f.write(output)
