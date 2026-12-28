"""Pair actual controls with the matching lines from the checked score."""
from base64 import b64encode
from html import escape
from pathlib import Path

root=Path(__file__).resolve().parents[1]
e=root/'evidence'
score=(root/'Conductor.mleko').read_text().splitlines()
banks=[
    ('Adaptive', 'Drop', 'Keep the kick and bass together',
     'Open Rules and choose Drop. Focus takes the deck whose section wins. Other takes its partner. With this pattern the rhythm comes from one track and the voice comes from the other.',
     'Press Scene on the Harmony row. Harmony now follows your written scenes whenever Drop wins. Leave the rhythm on Focus.',
     ['conduct(', 'arrange(drop,']),
    ('Stems', 'Stems', 'Make room for the vocal',
     'Open Edit score and choose Stems. Select A and Harmony. The lit pad on deck B means its vocal lowers A’s harmony whenever the vocal is active.',
     'Turn Duck depth down to hear less of the dip. Visual depth changes the threads on stage and leaves the audio level alone.',
     ['stem(dawn.harmony,','sidechain(dawn.harmony,']),
    ('Scenes','Scenes','Trade parts on beat four',
     'Choose Scenes and recall 02. This scene fades in over one beat. A sings, both decks drum, B carries the bass and the harmony rests.',
     'Press Split to divide this scene. On the second half, switch Drums from Both to B. Disable Adaptive to hear the written sequence on its own.',
     ['scene(4beat,']),
    ('Routing','Routing','Throw an echo across the decks',
     'Choose Routing and scroll to Echo · Dusk → Dawn. Hit uses transients from deck B to open an echo on deck A. Delay follows the beat.',
     'Switch Hit to Air and set Delay to 0.5. Compare how the high frequencies on B shape the echo on A. Send controls the amount.',
     ['echo(dawn,']),
    ('Timeline','Timeline','Choreograph the strands',
     'Choose Timeline and press Next from the first point to select beat four. The knobs and the graph follow the same point in the cycle.',
     'Raise Scatter at beat four and compare the next pass. Pull and Scatter stay active while the scenes control the mix.',
     ['at(4beat,'])
]
buttons=[]
pages=[]
for i,(name,tab,title,desc,exercise,prefixes) in enumerate(banks):
    png=(e/('ConductorStudio'+name+'.png')).read_bytes()
    assert int.from_bytes(png[16:20],'big')==1512 and int.from_bytes(png[20:24],'big')==982
    lines=[]
    for prefix in prefixes:
        line,=[line.strip() for line in score if line.strip().startswith(prefix)]
        lines.append(escape(line))
    buttons.append(f'<button aria-pressed="{str(i==0).lower()}" aria-controls="bank{i}">{tab}</button>')
    pages.append(f"""<section id="bank{i}" {'' if i==0 else 'hidden'}>
      <figure><img width="1512" height="982" alt="{tab} bank in the score editor" src="data:image/png;base64,{b64encode(png).decode()}"></figure>
      <article><small>0{i+1} / 05 &nbsp; {tab}</small><h1>{escape(title)}</h1><p>{escape(desc)}</p>
      <pre><code>{chr(10).join(lines)}</code></pre>
      <strong>Try it</strong><p>{escape(exercise)}</p></article></section>""")
page=(root/'tools/studio-guide.html').read_text().replace('{{LOGO}}',(root/'assets/wordmark.svg').read_text())
(e/'ConductorStudioGuide.html').write_text(page.replace('{{NAV}}',''.join(buttons)).replace('{{BANKS}}',''.join(pages)))
