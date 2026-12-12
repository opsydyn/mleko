"""Measure the same pre-compression grid used for the projectM music study."""
from probe import *
import hashlib,json,subprocess
out,native,blur=map(Path,sys.argv[1:4])
variant=sys.argv[4]
def read(path):
    return json.loads(path.read_text())
manifest=read(out/'manifest.json')
refs={key:read(here.parent/key/'measurements.json') for key in ['music-4.1.8','mleko-blur']}
assert all(x['manifest']==manifest for x in refs.values())
metrics=(music/'metrics.mjs').read_text()
js=metrics[:metrics.index('const rows = [];')]+"""
for(const file of process.argv.slice(3)){
  const data=readFileSync(file);
  assert.equal(data.length,size*120);
  const {levels,motionSeries,...row}=visual(data);
  console.log(JSON.stringify({...row,brightest:levels.indexOf(Math.max(...levels))*4+1}));
}
"""
rows=[]
for i in range(20):
    for w in widths(i):
        key=f'{i:02}-{w}'
        files={engine:out/f'{key}-{engine}.rgb' for engine in ['pm','authentic','before',variant]}
        expected={}
        if w in (1920,3840):
            for engine,folder,source,token in [('pm',native,'music-4.1.8','pm'),('authentic',native,'music-4.1.8','web'),('before',blur,'mleko-blur','web')]:
                files[engine]=folder/f'{key}-video-{token}.rgb'
                expected[engine]=next(r[token]['hash'] for r in refs[source]['rows'] if r['index']==i and r['width']==w)
        data=subprocess.check_output(['node','--input-type=module','-',out,*files.values()],input=js,text=True)
        row=dict(zip(files,map(json.loads,data.splitlines()),strict=True))
        for e,digest in expected.items(): assert digest==row[e]['hash']
        for e in files:
            log=files[e].with_suffix('.log')
            if e=='pm': row[e]['log']=log.read_text()
            elif e==variant: row[e]['gpu']=read(log)
        rows.append(dict(index=i,width=w,name=manifest['cases'][i]['name'],**row))
        print(i+1,w,*[round(row[e]['brightness'],3) for e in files],row['before']['hash']==row[variant]['hash'])
with (out/f'{variant}.json').open('x') as f:
    json.dump(dict(manifest=manifest,rows=rows),f,indent=2)
    f.write('\n')
