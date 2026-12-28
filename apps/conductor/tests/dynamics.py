"""Inspect a compiled solo instrument with Dynamics enabled and disabled."""
import json,shutil
from zipfile import ZipFile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
proof=root/'evidence'
proof.mkdir(exist_ok=True)
errors=[]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which("chromium"),
    args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']) as browser:
    p=browser.new_page(offline=True,viewport=dict(width=1480,height=1040),accept_downloads=True)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_default_timeout(120000)
    p.set_content((root/'dist/Dynamics.html').read_text())
    p.wait_for_function("() => !!document.getElementById('scenePreview')?.dataset.pose")
    def el(name): return p.locator('#'+name)
    def pose(): return json.loads(el('scenePreview').get_attribute('data-pose'))
    expect(el('moKey')).to_have_value('2')
    expect(el('moDynamics')).to_have_attribute('aria-checked','true')
    assert all(v>=0 for v in pose()['weights'].values())
    assert 'voices' not in pose()
    report={'solo':pose(),'edges':[]}
    p.screenshot(path=proof/'Dynamics.png')
    with p.expect_download() as save:
        el('projectSave').click()
    archive=root/'dist/Dynamics.zip'
    save.value.save_as(archive)
    with ZipFile(archive) as project:
        assert len(project.namelist())==4
        for path in project.namelist():
            assert project.read(path)==(root/path).read_bytes()
    el('moDynamics').click()
    expect(el('moDynamics')).to_have_attribute('aria-checked','false')
    report['off']=pose()
    assert abs(report['off']['weights']['iris']-.5)<1e-8
    el('sceneBack').click()
    expect(el('moDynamics')).to_have_attribute('aria-checked','true')
    assert pose()['weights']==report['solo']['weights']
    for k in (2,7,8):
        result=p.evaluate("""k=>{
          const {motionTimeline,motionAt}=mleko.engine;
          const time=motionTimeline().entries[k].time;
          const v=t=>{
            const a=motionAt(t);
            return [...a.acceleration,a.cue.twistAcceleration,a.cue.flightAcceleration]
          };
          const h=0.00001;
          const sides=[-1,1].map(s=>[v(time+s*h),v(time+s*2*h)]);
          const now=v(time);
          const error=Math.max(...sides.flatMap(([edge,far])=>
            edge.map((x,i)=>Math.abs(2*x-far[i]-now[i]))));
          return {time,now,error}
        }""",k)
        assert result['error']<1e-5,result
        report['edges'].append(result)
    assert not errors,errors
    report.update(browser=browser.version,errors=errors)
    (proof/'dynamics.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report['edges']))
