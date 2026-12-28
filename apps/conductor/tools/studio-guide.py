"""Pair actual controls with the matching lines from the checked score."""
from base64 import b64encode
from html import escape
from pathlib import Path
import sys

root=Path(__file__).resolve().parents[1]
e=root/'evidence'
console='--console' in sys.argv
stem='ConductorConsole' if console else 'ConductorStudio'
score_file=root/('Console.mleko' if console else 'Conductor.mleko')
score=score_file.read_text().splitlines()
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
title='Five ways to play the score'
subtitle='Score guide'
footer='These captures show the included score. In the player, use Apply score to hear your edits. Save .mleko exports the score without recordings.'
if console:
    title='From cue to handoff'
    subtitle='From cue to handoff'
    footer='Use the included recordings with Console.mleko. The example has Handoff enabled and Counterpoint bypassed. Applying a different score changes the rules and keeps your tracks.'
    banks=[
        ('Phrases','Phrases','Line up the drops',
         'Download the score above. In Conductor, choose Edit score → Open score and load Console.mleko. Open Phrases. Memory 02 marks the drop on deck A at beat 31. Memory 03 marks the drop on B at beat 44.',
         'Recall 02 and tap + to move A’s cue by one beat. Watch the highlighted cue change, then press Undo. The three weights decide which sections to favour. A weight of zero excludes that section.',
         ['phrase(', 'pair(drop,', 'cue(dawn.drop,', 'cue(dusk.drop,']),
        ('Harmony','Harmony','Give the intro a key',
         'Open Harmony and recall 01. The keyboard sets the root for the highlighted passage. A minor is written into deck A’s first eight beats. The next memory returns deck A to automatic detection.',
         'Press D and leave Minor lit. Only the first override changes. Try Exact for a stricter match or Compatible for a smaller pitch shift. Limit sets the range in semitones. Press Undo to return to the example.',
         ['harmony(mode:', 'key(dawn, at: 0beat,', 'key(dawn, at: 8beat,']),
        ('Handoff','Handoff','Pass the lead to B',
         'Open Handoff. The curve places the 16-beat fade inside a 32-beat lookahead. Exchange trades the bass between decks. Native key brings B to its own pitch as the drop arrives.',
         'Set Duration to 8 beats. Press Apply score, open the phrase map and press Cue mix. Press Play both to hear the shorter handoff. Reopen the editor to adjust Scatter and Pull during the fade or Flash and Merge at the landing.',
         ['anticipate:', 'duration:', 'arrive:', 'on transition.tension', 'on transition.resolve']),
    ]
buttons=[]
pages=[]
for i,(name,tab,title,desc,exercise,prefixes) in enumerate(banks):
    png=(e/(stem+name+'.png')).read_bytes()
    assert int.from_bytes(png[16:20],'big')==1512 and int.from_bytes(png[20:24],'big')==982
    lines=[]
    for prefix in prefixes:
        line,=[line.strip() for line in score if line.strip().startswith(prefix)]
        lines.append(escape(line))
    buttons.append(f'<button aria-pressed="{str(i==0).lower()}" aria-controls="bank{i}">{tab}</button>')
    pages.append(f"""<section id="bank{i}" {'' if i==0 else 'hidden'}>
      <figure><img width="1512" height="982" alt="{tab} bank in the score editor" src="data:image/png;base64,{b64encode(png).decode()}"></figure>
      <article><small>0{i+1} / {len(banks):02d} &nbsp; {tab}</small><h1>{escape(title)}</h1><p>{escape(desc)}</p>
      <pre><code>{chr(10).join(lines)}</code></pre>
      <strong>Try it</strong><p>{escape(exercise)}</p></article></section>""")
page=(root/'tools/studio-guide.html').read_text().replace('{{LOGO}}',(root/'assets/wordmark.svg').read_text())
if console:
    payload=b64encode(score_file.read_bytes()).decode()
    buttons.append(f'<a href="data:text/plain;base64,{payload}" download="Console.mleko">Download Console.mleko ↓</a>')
page=page.replace('{{TITLE}}',title).replace('{{SUBTITLE}}',subtitle).replace('{{FOOTER}}',escape(footer))
(e/(stem+'Guide.html')).write_text(page.replace('{{NAV}}',''.join(buttons)).replace('{{BANKS}}',''.join(pages)))
