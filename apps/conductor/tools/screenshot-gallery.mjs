import { readFileSync, writeFileSync } from 'node:fs';
// Called with trusted build-time captions and local screen captures only.
export function makeGallery(title, prefix, slides) {
  const body = slides
    .map(
      ([file, label, time, name, caption, imagePrefix = prefix], i) =>
        `<article ${i ? 'hidden' : ''}><div><small>${time}</small><h2>${name}</h2><p>${caption}</p></div><img alt="${name}" src="data:image/png;base64,${readFileSync('evidence/' + imagePrefix + file + '.png').toString('base64')}"></article>`
    )
    .join('');
  const tabs = slides
    .map(([, label], i) => `<button aria-pressed="${i === 0}">${label}</button>`)
    .join('');
  writeFileSync(
    'dist/' + prefix + '-Guide.html',
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prism / ${title} · Blend studio</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#080d1a;color:#fff0d9;font:15px/1.5 Arial,sans-serif}
main{width:min(1500px,96%);margin:auto}header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:1px solid #fff2;padding:16px 0}
h1{font-size:23px;margin:0;letter-spacing:-.7px}b{color:#fe75a8}
nav{display:flex;flex-wrap:wrap;gap:4px}button{border:0;background:#151e30;border-radius:20px;padding:9px 14px;cursor:pointer;color:inherit;font-weight:bold}
button:hover{color:#85e6e3}button[aria-pressed=true]{background:#ffe9cd;color:#0c1323}
article:not([hidden]){display:grid;grid-template-columns:235px auto;align-items:center;gap:24px;padding-top:16px}
img{max-width:100%;max-height:calc(100dvh - 120px);display:block;margin:auto;box-shadow:0 0 0 1px #fff3;border-radius:5px}
small{font:13px monospace;color:#85e6e3}h2{font-size:29px;letter-spacing:-1px;line-height:1.04;margin:12px 0}p{color:#bdc6db}
@media(max-width:900px){article:not([hidden]){display:block}button{padding:7px 10px}}
</style></head>
<body><main><header><h1>Prism <b>/</b> ${title}</h1><nav aria-label="Screenshots">${tabs}</nav></header>
${body}</main>
<script>
const pages=[...document.querySelectorAll('article')], tabs=[...document.querySelectorAll('button')];
let index=0;
function select(i){index=(i+pages.length)%pages.length;pages.forEach((p,j)=>{p.hidden=index!==j;tabs[j].setAttribute('aria-pressed',String(index===j))})}
tabs.forEach((b,i)=>b.onclick=()=>select(i));
addEventListener('keydown',e=>{if(e.key==='ArrowRight')select(index+1);if(e.key==='ArrowLeft')select(index-1)});
</script></body></html>`
  );
}
