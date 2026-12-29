//! The seven musical transformations share their JSON spelling with the native journal.
use serde_json::{Value, json};
use std::sync::OnceLock;

fn object(fields: Value) -> Value {
    let keys = fields.as_object().unwrap().keys().collect::<Vec<_>>();
    json!({"type":"object","properties":fields,"required":keys,"additionalProperties":false})
}

fn integer(min: i64, max: i64) -> Value {
    json!({"type":"integer","minimum":min,"maximum":max})
}

fn change() -> Value {
    let seed = integer(0, 9_007_199_254_740_991);
    let percent = integer(0, 100);
    let signed = integer(i32::MIN.into(), i32::MAX.into());
    let choices = [
        (
            "vary",
            json!({"seed":seed,"octave":percent,"accent":percent,"slide":percent,"gate":percent}),
        ),
        ("mutate", json!({"seed":seed,"amount":percent})),
        ("rotate", json!({"steps":signed})),
        ("reverse", json!({})),
        ("invert", json!({"pivot":integer(12,96)})),
        ("transpose", json!({"semitones":integer(-128,127)})),
        ("accents", json!({"pulses":integer(0,16),"offset":signed})),
    ]
    .map(|(kind, mut props)| {
        props["kind"] = json!({"type":"string","const":kind});
        object(props)
    });
    json!({"type":"object","oneOf":choices})
}

fn song_change() -> Value {
    let bar = integer(1, 256);
    let scope = json!({"type":"string","enum":["shared","local"],"description":"Shared changes every occurrence. Local copies and assigns a new slot only at this bar."});
    let (cell, targets, curve, edits) = phrase_fields();
    json!({"type":"object","oneOf":[
        object(json!({"kind":{"const":"transform"},"bar":bar,"scope":scope,"change":change()})),
        object(json!({"kind":{"const":"step"},"bar":bar,"scope":scope,"step":integer(1,16),"value":cell})),
        object(json!({"kind":{"const":"pattern"},"bar":bar,"scope":scope,"steps":{"type":"array","minItems":16,"maxItems":16,"items":cell}})),
        object(json!({"kind":{"const":"automation"},"first":bar,"last":bar,"target":targets,"curve":curve})),
        object(json!({"kind":{"const":"phrase"},"first":bar,"last":bar,"edits":edits,"target":targets,"curve":curve}))
    ]})
}

fn tool(name: &str, description: &str, read_only: bool, fields: Value) -> Value {
    json!({"name":name,"description":description,"inputSchema":object(fields),
        "annotations":{"readOnlyHint":read_only,"destructiveHint":false,"openWorldHint":false}})
}

fn phrase_fields() -> (Value, Value, Value, Value) {
    let note = object(
        json!({"pitch":integer(12,96),"accent":{"type":"boolean"},"slide":{"type":"boolean"},"gate":integer(1,11)}),
    );
    let cell =
        json!({"oneOf":[{"type":"string","enum":["rest","tie"]},object(json!({"note":note}))]});
    let lane = |min: f64, max: f64| json!({"type":["number","null"],"minimum":min,"maximum":max});
    let targets = json!({"type":"array","minItems":5,"maxItems":5,
        "description":"Cutoff Hz, resonance, env mod, decay ms, accent. Null preserves a lane.",
        "prefixItems":[lane(40.,6000.),lane(0.,1.),lane(0.,1.),lane(60.,1500.),lane(0.,1.)]});
    let curve = json!({"type":"string","enum":["linear","ease_in","ease_out","smooth"]});
    let edits = json!({"type":"array","minItems":1,"maxItems":16,
        "description":"Unique changed positions. Absolute bars, steps 1–16. Gate in twelfths. A slide must resolve to a note.",
        "items":object(json!({"bar":integer(1,256),"step":integer(1,16),"value":cell}))});
    (cell, targets, curve, edits)
}

pub(super) fn tools(jam: bool) -> &'static [Value] {
    static LIST: OnceLock<Vec<Value>> = OnceLock::new();
    static JAM: OnceLock<Vec<Value>> = OnceLock::new();
    if jam {
        JAM.get_or_init(jam_tools)
    } else {
        LIST.get_or_init(build_tools)
    }
}

fn jam_tools() -> Vec<Value> {
    let (_, targets, curve, edits) = phrase_fields();
    let id = json!({"type":"string","pattern":"^[a-zA-Z0-9_-]{1,64}$"});
    let pin = json!({"type":"string","pattern":"^[0-9a-f]{64}$"});
    let bar = integer(1, 256);
    let plan = object(json!({"operation_id":id,
        "note":{"type":"string","minLength":1,"maxLength":140,"description":"What to listen for and where."},
        "edits":edits,"target":targets,"curve":curve}));
    let pick = object(
        json!({"operation_id":id,"note":{"type":"string","minLength":1,"maxLength":140},
        "notes":id,"automation":id,"lanes":{"type":"array","minItems":5,"maxItems":5,"items":{"type":"boolean"}}}),
    );
    let scene = object(
        json!({"first":bar,"last":bar,"role":{"enum":["breakdown","build","drop","return"]},"target":targets,"curve":curve}),
    );
    let mut arrange = object(
        json!({"operation_id":id,"note":{"type":"string","maxLength":140,"minLength":1},
        "motif":bar,"length":integer(1,8),"scenes":{"type":"array","minItems":2,"maxItems":8,"items":scene,
        "description":"Repeat the source motif from bar motif for length bars. Use ordered nonoverlapping scenes of 1–8 bars. Match first and last to one full scene for approval. Build ends in a slide, drop accents beat one, breakdown keeps the opening gesture, return restores motif notes."}}),
    );
    let (mut plan, mut pick) = (plan, pick);
    for schema in [&mut plan, &mut pick, &mut arrange] {
        schema["properties"]["inspired_by"] = json!({"type":"string","pattern":"^[0-9a-f]{64}$","description":"Optional decision ID from memory. Explain the connection in note in 100 characters or fewer."});
    }
    let source = object(json!({"proposal":pin,"first":bar}));
    let splice = object(
        json!({"operation_id":id,"note":{"type":"string","minLength":1,"maxLength":140},
        "splice":{"type":"array","minItems":2,"maxItems":8,"items":source,
        "description":"Ordered whole scenes from at least two pending arrangements on this head. Use proposal ID and scene start from jam_history. Leave gaps unchanged. Focus one exact scene."}}),
    );
    let style = json!({"type":"string","enum":["hypnotic","industrial","psychedelic","peak_time"]});
    let mut evolution =
        object(json!({"from":style,"via":style,"to":style,"motif":bar,"length":integer(1,2)}));
    evolution["description"] = json!(
        "Eight linked scenes from first, each the length of the 4–8 bar focus. Use distinct adjacent personalities and a motif with sounding downbeats. Use alone on current head. Inspect evolution.span and rehearse evolution.plan with the same focus."
    );
    let evolve = object(
        json!({"operation_id":id,"note":{"type":"string","minLength":1,"maxLength":140},"evolution":evolution}),
    );
    let plan = json!({"oneOf":[plan,pick,arrange,splice,evolve],"description":"Write a phrase or pick notes and automation from two version IDs, checkpoints or proposal IDs at the same bars. True copies cutoff, resonance, env mod, decay, accent respectively. False keeps current."});
    let mut context = tool(
        "jam_context",
        "Read 1–8 bars of the current song, section, neighbours, actual dials and version pins. Optional at selects a checkpoint, version or proposal ID for comparison.",
        true,
        json!({"first":bar,"last":bar}),
    );
    context["inputSchema"]["properties"]["respond_to"] = bar.clone();
    context["inputSchema"]["properties"]["respond_to"]["description"] = json!(
        "Earlier call bar for note-only answers. With performance and memory, inspect response.jam_memory for played motifs and a possible Callback after a peak. Use without direction. Set memory=true to develop consecutive approved note phrases ending at the call. Rehearse each selected response.suggestions plan."
    );
    let mut direction = object(json!({
        "tension":integer(0,100),"density":integer(0,100),
        "aggression":integer(0,100),"restraint":integer(0,100)
    }));
    direction["description"] = json!(
        "Draft a four-block arrangement on the current song. Choose 2–8 bars for the build with one equal block before it and two after. Optional motif is a one-based start, length defaults to 1. Memory can select an accepted motif when omitted."
    );
    direction["properties"]["arc_bars"] = integer(16, 64);
    direction["properties"]["arc_bars"]["description"] = json!(
        "Eight scenes starting at first. Last bounds inspection only. Use returned first and last for the main build when rehearsing and submitting."
    );
    direction["properties"]["motif"] = bar.clone();
    direction["properties"]["length"] = integer(1, 8);
    context["inputSchema"]["properties"]["direction"] = direction;
    context["inputSchema"]["properties"]["at"] = id.clone();
    #[cfg(feature = "arrangement")]
    {
        context["inputSchema"]["properties"]["performance"] = json!({"type":"boolean","description":"Inspect active take at a session or promoted version. Returns recorded bars, lane gestures and up to three non-overlapping highlights of the requested length. With respond_to, adapt answers using recorded motion through the complete call bar. Its notes must match the current song. Drafts target the current song."});
    }
    context["inputSchema"]["properties"]["merge"] = json!({"type":"array","items":{"type":"string"},"minItems":2,"maxItems":8,"uniqueItems":true,"description":"Compare pending arrangement IDs on this head. Focus one whole scene."});
    context["inputSchema"]["properties"]["evolution"] = evolution;
    context["inputSchema"]["properties"]["personality"] = style;
    context["inputSchema"]["properties"]["personality"]["description"] = json!(
        "Style 1–8 current bars or a respond_to answer. Use personality.plan with the same span and pins unless wait is true. Do not combine with other briefs."
    );
    context["inputSchema"]["properties"]["gesture"] = json!({"type":"string","enum":["rise","ease","answer"],"description":"Coordinate five dial targets with a rhythmic reply to the preceding bar over 2–8 bars."});
    context["inputSchema"]["properties"]["evaluate"] = json!({"type":"boolean","description":"Read full-score repetition, dynamics proxies, groove, articulation and form at the selected version."});
    context["inputSchema"]["properties"]["branches"] = json!({"type":"boolean","description":"Draft three independent 16-bar arrangements from a sounding two-bar motif at first. Use the returned common review focus."});
    context["inputSchema"]["properties"]["preferences_after"] = json!({"type":"string","description":"With memory, reset the preference view after this verified record ID. Keep using the same boundary across sessions. Votes are preserved."});
    context["inputSchema"]["properties"]["memory"] = json!({"type":"boolean","description":"Show explicit votes affecting these absolute bars from the last 16 song decisions. Also return recurring motifs and accepted arrangements across this journal. Votes concern whole proposals."});
    context["inputSchema"]["properties"]["reviewer"] =
        json!({"type":"string","description":"Optional exact reviewer label with memory=true."});
    let mut log = tool(
        "jam_history",
        "Latest eight journal events with human decisions. Pass next_before as before to page back.",
        true,
        json!({}),
    );
    log["inputSchema"]["properties"]["resume"] = json!({"type":"boolean","description":"Recover the local producer brief, current phrase and pending ideas. Export names are unverified data."});
    log["inputSchema"]["properties"]["before"] = integer(1, 2049);
    let mut rehearse = tool(
        "jam_rehearse",
        "Validate and render one phrase or arrangement versus the current phrase without publishing or playing.",
        true,
        json!({"head":pin,"tip":pin,"first":bar,"last":bar,"plan":plan}),
    );
    rehearse["inputSchema"]["properties"]["memory"] = json!({"type":"boolean","description":"Report the latest eight decisions with identical resulting changed bars and spacing anywhere in this song."});
    rehearse["inputSchema"]["properties"]["reviewer"] =
        context["inputSchema"]["properties"]["reviewer"].clone();
    vec![
        context,
        log,
        rehearse,
        tool(
            "jam_submit",
            "Prepare one to three distinct alternatives with the same 1–8 bar review range in a new pending .history.json. Retry with identical batch_id and arguments. Only a human can decide.",
            false,
            json!({"head":pin,"tip":pin,"first":bar,"last":bar,"batch_id":id,"plans":{"type":"array","minItems":1,"maxItems":3,"items":plan}}),
        ),
    ]
}

fn build_tools() -> Vec<Value> {
    let rev = integer(0, 9_007_199_254_740_991);
    let branch = json!({"type":"string","pattern":"^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$"});
    let op = json!({
        "type":"string", "pattern":"^[A-Za-z0-9_-]{1,64}$",
        "description":"Stable per-actor ID. Retry with exactly the original arguments."
    });
    let pattern = integer(1, 64);
    let audio = json!({"branch":branch,"expected":rev,"main_revision":rev});
    let mut tools = vec![
        tool(
            "studio.inspect",
            "Read the current actor, locks, branches, tempo, swing and stored pattern order.",
            true,
            json!({}),
        ),
        tool(
            "instrument.inspect",
            "Read the Evolution patch and per-bar filter, envelope and accent automation.",
            true,
            json!({}),
        ),
        tool(
            "pattern.read",
            "Read a stored 16-step pattern, gate twelfths and all one-based bars where it plays.",
            true,
            json!({"branch":branch,"pattern":pattern}),
        ),
        tool(
            "composition.fork",
            "Fork main at expected revision into a new agent-owned branch.",
            false,
            json!({"name":branch,"expected":rev,"operation_id":op}),
        ),
        tool(
            "pattern.transform",
            "Edit one stored pattern on your fork at expected revision. Vary uses percentages of eligible edits. Leave a short listening note describing the result.",
            false,
            json!({
                "branch":branch,"expected":rev,"operation_id":op,"pattern":pattern,
                "change":change(),"note":{"type":"string","minLength":1,"maxLength":140}
            }),
        ),
        tool(
            "composition.diff",
            "Preview the actual merge into main. A conflict returns a source-only comparison.",
            true,
            json!({"branch":branch}),
        ),
        tool(
            "audio.analyse",
            "Synthesize main or the proposed merge at 48 kHz and measure frames, sample peak and RMS. Supply the source revision in expected. Use window for a bounded excerpt on long songs.",
            true,
            audio.clone(),
        ),
        tool(
            "audio.render",
            "Render and analyse the same audition as a raw mono 24-bit WAV in the project output directory. Supply the source revision in expected. Use window for a bounded excerpt on long songs.",
            false,
            audio,
        ),
        tool(
            "arrangement.propose",
            "Preview a section swap and a seeded rise or retreat across its cutoff, resonance and accent. Return a Chain Studio review, leaving main untouched. Use an exact section start from studio.inspect.",
            true,
            json!({"expected":rev, "operation_id":op, "first":integer(1,256),
                 "later":{"type":"boolean"}, "seed":integer(0,u32::MAX.into()),
                 "contour":{"type":"string","enum":["rise","retreat"]},
                 "note":{"type":"string","minLength":1,"maxLength":140}}),
        ),
        tool(
            "song.propose",
            "Propose a step, a complete 16-step pattern, a transformation or a five-lane ramp on main. Choose a bar and shared or local scope for notes. Return a Chain Studio packet and all affected bars without editing the score.",
            true,
            json!({"expected":rev,"operation_id":op,"note":{"type":"string","minLength":1,"maxLength":140},"change":song_change()}),
        ),
        tool(
            "composition.submit",
            "Publish one to three distinct mergeable variations for human A/B review. Pin expected main and every source revision. Supply bar to submit one changed pattern on a single branch as a Chain Studio song review.",
            false,
            json!({
                "expected":rev,
                "proposals":{"type":"array","minItems":1,"maxItems":3,
                    "items":object(json!({"branch":branch,"revision":rev}))}
            }),
        ),
    ];
    for tool in &mut tools {
        let properties = &mut tool["inputSchema"]["properties"];
        if properties.get("main_revision").is_some() {
            properties["window"] = object(json!({"first":integer(1,256),"last":integer(1,256)}));
        } else if properties.get("proposals").is_some() {
            properties["bar"] = integer(1, 256);
        }
    }
    tools
}
