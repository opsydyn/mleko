"""Exercise real WebCodecs output and independently parse the downloaded movie."""
import hashlib, json, math, os, subprocess, tempfile, time
from pathlib import Path

def verify_movie(page,report,photo,pcm,score,evidence):
    js,wait=page.evaluate,page.wait_for_function
    take=report['take']
    count=math.ceil(take['frames']*60/take['sampleRate'])
    assert js('mleko.take.read().film.frames')==count
    assert js('mleko.source')!=score  # edits after STOP must not replace the score in the movie
    def key(name):
        page.click('[data-trace-key="'+name+'"] button')
    # Cancel a real encoding job and check that its private file is gone.
    key('movie')
    wait('mleko.take.read().film.progress>0')
    key('movie')
    wait('!mleko.take.read().busy')
    assert js('mleko.take.read().film.detail').startswith('Cancelled'),js('mleko.take.read()')
    assert js("""async()=>{const root=await navigator.storage.getDirectory();
      const dir=await root.getDirectoryHandle('mleko-cinema');
      for await(const entry of dir.keys())return false;
      return true}""")
    report['cancelledCleanly']=True
    wait('!document.getElementById("notice").textContent')
    # Observe source pictures without modifying the canvas or encoder.
    # Sample a small grid on the input side and compare against decoded images.
    js("""()=>{
      window.pictureChecks=[];
      const original=window.VideoFrame;
      const surface=document.createElement('canvas');
      surface.width=96;surface.height=54;
      const c=surface.getContext('2d',{willReadFrequently:true});
      c.imageSmoothingQuality='high';
      window.VideoFrame=new Proxy(original,{construct(target,args){
        const [source,timing]=args,i=Math.round(timing.timestamp*60/1e6);
        if(i%45===0){
          c.drawImage(source,0,0,96,54);
          const row=c.getImageData(0,0,96,54).data;
          pictureChecks.push([i,Array.from(row).filter((_,k)=>k%4!==3)]);
        }
        return Reflect.construct(target,args);
      }});
    }""")
    start=time.monotonic()
    with page.expect_download(timeout=180000) as job:
        key('movie')
        wait('mleko.take.read().film.progress>=12 || !mleko.take.read().busy')
        assert js('mleko.take.read().film.active'),js('mleko.take.read()')
        photo('Export')
        wait('!mleko.take.read().busy',timeout=165000)
        assert js('mleko.take.read().film.last'),js('mleko.take.read()')
    result=js('mleko.take.read().film.last')
    assert result['frames']==count and result['audioFrames']==take['frames'] and result['peakBatch']<=6
    result['exportSeconds']=time.monotonic()-start
    assert job.value.suggested_filename.endswith('.mkv')
    movie=job.value.path()
    if os.environ.get('CINEMA_EXPORT'):
        job.value.save_as(os.environ['CINEMA_EXPORT'])
    report['movie']=result
    def command(*args):
        return subprocess.check_output(args,stderr=subprocess.PIPE)
    metadata=json.loads(command('ffprobe','-v','error','-of','json','-show_streams','-show_format','-show_packets',
                           '-show_entries','packet=stream_index,pts,duration,size','-i',movie))
    video,audio,attachment=metadata['streams']
    assert video['width']==1920 and video['height']==1080
    assert video['r_frame_rate']==video['avg_frame_rate']=='60/1'
    assert video['time_base']==audio['time_base']=='1/1000000'
    assert audio['channels']==2 and audio['codec_name']=='pcm_s24le'
    assert int(audio['sample_rate'])==take['sampleRate']
    assert attachment['tags']['filename']=='Cinema.mleko'
    result.update(width=video['width'],height=video['height'],fps=video['avg_frame_rate'],audio=audio['codec_name'])
    packets=metadata['packets']
    v=[p for p in packets if p['stream_index']==0]
    a=[p for p in packets if p['stream_index']==1]
    assert len(v)==len(a)==count
    end=round(1e6*take['frames']/take['sampleRate'])
    for i,(picture,sound) in enumerate(zip(v,a)):
        assert picture['pts']==round(i*1e6/60)
        assert picture['pts']+picture['duration']==(v[i+1]['pts'] if i+1<count else end),picture
        sample=i*take['sampleRate']//60
        assert sound['pts']==round(1e6*sample/take['sampleRate'])
        assert int(sound['size'])==6*(min(take['frames'],(i+1)*take['sampleRate']//60)-sample)
    assert abs(float(metadata['format']['duration'])*1e6-end)<1
    result['endUs']=end
    result['timestampsChecked']=count*2
    with tempfile.TemporaryDirectory() as tmp:
        attached=Path(tmp,'score.mleko')
        raw=command('ffmpeg','-v','error','-dump_attachment:t:0',attached,'-i',movie,
                 '-map','0:a:0','-c:a','copy','-f','s24le','pipe:1')
        assert attached.read_bytes()==score.encode()
        assert raw==pcm
        result['exactScore']=result['exactStereo']=True
    result['sha256']=hashlib.sha256(movie.read_bytes()).hexdigest()
    pictures=command('ffmpeg','-v','error','-i',movie,'-map','0:v:0','-vf','scale=96:54:flags=area',
                     '-pix_fmt','rgb24','-fps_mode','passthrough','-f','rawvideo','pipe:1')
    size=96*54*3
    assert len(pictures)==count*size
    errors=[]
    for i,source in js('pictureChecks'):
        decoded=pictures[i*size:(i+1)*size]
        errors.append(sum(abs(x-y) for x,y in zip(source,decoded))/size)
    result['decodedComparisons']=len(errors)
    result['maxMeanRGBError8bit']=max(errors)
    unique=len({pictures[i*size:(i+1)*size] for i in range(count)})
    result['distinctThumbnails']=unique
    print('Movie',result,flush=True)
    assert len(errors)>=4 and max(errors)<9 and unique>count//2
    command('ffmpeg','-y','-v','error','-ss',str(take['seconds']*.56),'-i',movie,'-map','0:v:0',
                '-frames:v','1',evidence/'ConductorCinemaFrame.png')

def verify_minute(page,report):
    # The native picker cannot be clicked headlessly. Supply a real isolated
    # FileSystemFileHandle. The browser still writes, seeks, patches and closes.
    js,wait=page.evaluate,page.wait_for_function
    take=report['take']
    expected=math.ceil(take['frames']*60/take['sampleRate'])
    start=time.monotonic()
    page.click('[data-trace-key="disk"] button')
    wait('mleko.take.read().film.active || mleko.take.read().film.error')
    while time.monotonic()-start<650:
        state=js('mleko.take.read().film')
        print('Rendered',state['progress'],'/',state['frames'],flush=True)
        if not state['active']:break
        page.wait_for_timeout(5000)
    assert state['last'] and not state['error'],state
    movie=report['movie']=state['last']
    movie['renderSeconds']=round(time.monotonic()-start,3)
    movie['destination']='FileSystemWritableFileStream with browser-private file substituted for the native file picker.'
    assert movie['frames']==expected and movie['storage']=='disk'
    size=js('async()=>{window.movieFile=await movieHandle.getFile();return movieFile.size}')
    assert size==movie['bytes']
    # Bounded reads to an anonymous verification file, never to a published destination.
    import base64
    if hasattr(os,'memfd_create'):
        target=os.fdopen(os.memfd_create('cinema-verify'),'w+b')
    else:
        target=tempfile.TemporaryFile()
    with target:
        for pos in range(0,size,2**21):
            text=js("""pos=>new Promise((res,rej)=>{
              const reader=new FileReader();
              reader.onload=()=>res(reader.result.split(',')[1]);
              reader.onerror=()=>rej(reader.error);
              reader.readAsDataURL(movieFile.slice(pos,pos+2097152));
            })""",pos)
            target.write(base64.b64decode(text))
        assert target.tell()==size
        js("""async()=>{window.movieFile=null;const dir=await navigator.storage.getDirectory();
          await dir.removeEntry(movieHandle.name)}""")
        target.seek(0)
        result=json.loads(subprocess.check_output(['ffprobe','-v','error','-of','json','-show_packets',
            '-show_entries','packet=stream_index,pts,duration,size:stream=codec_name,width,height,avg_frame_rate,sample_rate,channels:format=duration','-i','pipe:0'],stdin=target))
        v,a=result['streams'][:2]
        assert (v['width'],v['height'],v['avg_frame_rate'])==(1920,1080,'60/1')
        assert a['codec_name']=='pcm_s24le' and a['channels']==2 and int(a['sample_rate'])==take['sampleRate']
        pts=[pkt for pkt in result['packets'] if pkt['stream_index']==0]
        sound=[pkt for pkt in result['packets'] if pkt['stream_index']==1]
        assert len(pts)==len(sound)==expected
        end=round(1e6*take['frames']/take['sampleRate'])
        for i,p in enumerate(pts):
            assert p['pts']==round(i*1e6/60)
            assert p['pts']+p['duration']==(pts[i+1]['pts'] if i+1<expected else end)
            assert sound[i]['pts']==round((i*take['sampleRate']//60)*1e6/take['sampleRate'])
        movie.update(ptsChecks=2*expected,endUs=end,width=v['width'],height=v['height'],fps=v['avg_frame_rate'])
        target.seek(0)
        data=subprocess.check_output(['ffmpeg','-v','error','-i','pipe:0','-map','0:a','-c:a','copy','-f','s24le','pipe:1'],stdin=target)
        with page.expect_download() as job:page.click('[data-take="wav"] button')
        assert data==job.value.path().read_bytes()[44:]
        movie['exactStereo']=True
