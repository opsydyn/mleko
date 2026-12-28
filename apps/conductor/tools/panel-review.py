"""Make a portable comparison from the two actual playback captures."""
from base64 import b64encode
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
page=(root/'tools/panel-review.html').read_text()
for key,name in (('PREVIOUS','ConductorDecksPrevious'),('PANEL','ConductorDecksLive')):
    image=(evidence/(name+'.png')).read_bytes()
    assert int.from_bytes(image[16:20],'big')==1512 and int.from_bytes(image[20:24],'big')==982
    page=page.replace('{{'+key+'}}','data:image/png;base64,'+b64encode(image).decode('ascii'))
page=page.replace('{{MARK}}',(root/'assets/wordmark.svg').read_text())
(evidence/'ConductorReview.html').write_text(page)
