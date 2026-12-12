"""Standalone chapter navigation and blind A/B playback beside the two local reels."""
import json, sys
from pathlib import Path
out = Path(sys.argv[1])
rows=json.loads((Path(sys.argv[2])/'measurements.json').read_text())['rows']
data=[dict(name=r['name'].split('/')[-1][:-5],width=r['width'],index=r['index'],
           pm=r['pm']['p95'],web=r['web']['p95'],mae=r['mae']) for r in rows]
html="""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Widmo · Music comparison</title>
<style>
body{background:#101216;color:#fafafa;font:16px/1.5 system-ui;margin:4vh auto;padding:0 4vw;max-width:1050px}
h1{font-size:clamp(20px,3vw,32px);letter-spacing:-.03em}
header,.labels,nav{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
header{justify-content:space-between;color:#76dfc2;font-weight:600}
button,select{background:#222831;color:white;border:1px solid #495260;padding:.65rem;border-radius:6px;font:inherit;max-width:100%}
button{cursor:pointer}button:hover{background:#394653}
.labels{justify-content:space-around;font-weight:bold;color:#76dfc2;margin:1em 0 .4em}
video{display:block;width:100%;background:black;aspect-ratio:32/9}
p{color:#b6bdcb}section{margin-top:1em}select#track{flex:1}
</style>
<header>WIDMO &nbsp; / &nbsp; 20 ORIGINALS <select aria-label="Source render size" id="resolution"><option value="1920">1080p source</option><option value="3840">4K source</option></select></header>
<h1 id="title"></h1>
<nav><button id="previous">Previous</button><select id="track" aria-label="Preset"></select><button id="next">Next</button></nav>
<div class="labels"><span id="left">A</span><span id="right">B</span></div>
<video id="player" controls playsinline preload="metadata" src="1920.mp4"></video>
<section><button id="reveal">Reveal renderers</button> <label><input type="checkbox" id="loop" checked> Repeat this preset</label></section>
<p id="numbers"></p>
<p>Both sides use the same 120 BPM stereo score. Look for changes in brightness, trails and beat response. Positions stay fixed. Each 8-second excerpt samples the source at 320 × 180 per side and 15 fps. Use the separate timing measurements for smoothness. Contains flashing images.</p>
<script>
const rows=DATA, el=id=>document.getElementById(id),player=el("player"),track=el("track")
let index=0,shown=false
for(const r of rows.filter(r=>r.width===1920))track.add(new Option(String(r.index+1).padStart(2,'0')+' · '+r.name,r.index))
function display(){
 const r=rows.find(r=>r.index===index&&r.width===Number(el('resolution').value))
 el('title').textContent=r.name
 el('left').textContent=shown?'projectM 4.1.8':'A'
 el('right').textContent=shown?'Widmo Authentic':'B'
 el('reveal').textContent=shown?'Hide renderers':'Reveal renderers'
 el('numbers').textContent=shown?'Render and wait p95 · '+r.pm.toFixed(2)+' ms vs '+r.web.toFixed(2)+' ms. Sampled mean RGB error · '+r.mae.toFixed(3)+' / 255.':''
 track.value=index
}
function seek(n){index=(n+20)%20;player.currentTime=8*index;display()}
track.onchange=()=>seek(Number(track.value))
el('next').onclick=()=>seek(index+1)
el('previous').onclick=()=>seek(index-1)
el('reveal').onclick=()=>{shown=!shown;display()}
el('resolution').onchange=()=>{
 const t=player.currentTime,playing=!player.paused
 player.src=el('resolution').value+'.mp4'
 player.onloadedmetadata=()=>{player.currentTime=t;if(playing)player.play()}
 display()
}
player.onseeked=()=>{index=Math.min(19,Math.floor(player.currentTime/8));display()}
player.ontimeupdate=()=>{
 if(player.seeking||player.paused)return
 if(el('loop').checked&&player.currentTime>=8*(index+1)){seek(index);return}
 const n=Math.min(19,Math.floor(player.currentTime/8))
 if(index!==n){index=n;display()}
}
player.onended=()=>{if(el('loop').checked){seek(index);player.play()}}
display()
</script></html>"""
(out/'index.html').write_text(html.replace('DATA',json.dumps(data).replace('</','<\\/')))
