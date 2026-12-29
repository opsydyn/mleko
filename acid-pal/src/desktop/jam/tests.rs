#[path = "../../../tests/support/allocations.rs"]
mod allocations;
use super::*;
use allocations::CALLS;
use serde_json::Value;

const SCORE: &str = include_str!("../../../compositions/ap-001/countercurrent.json");

fn start(period: usize, mode: &str, document: &str) -> Value {
    json!({"id":1,"kind":"start","requested":period,"mode":mode,"document":document,
           "held":[null,null,null,null,null],"mix":[520,0.74,0.58,215,0.78,1,1,0,0,0,0]})
}

fn request(mut body: Value) -> Request {
    body["id"] = json!(1);
    serde_json::from_str::<Envelope>(&body.to_string())
        .unwrap()
        .request
}

fn setup(body: Value, rate: u32) -> Result<(Panel, audio::Audio), String> {
    let Request::Start(s) = request(body) else {
        panic!()
    };
    audio::prepare(&s, rate, 2)
}

fn read(panel: &mut Panel) -> Value {
    serde_json::from_str(&panel.read().unwrap()).unwrap()
}

fn block(render: &mut audio::Audio, period: usize, pcm: &mut Vec<f32>) {
    let mut stereo = [0.; 1024];
    let out = &mut stereo[..period * 2];
    let before = CALLS.get();
    render.fill(out, Duration::ZERO);
    assert_eq!(
        CALLS.get(),
        before,
        "allocation or free during a native block"
    );
    for pair in out.as_chunks::<2>().0 {
        assert_eq!(pair[0].to_bits(), pair[1].to_bits());
        pcm.push(pair[0]);
    }
}

fn finish(
    panel: &mut Panel,
    render: &mut audio::Audio,
    period: usize,
    pcm: &mut Vec<f32>,
) -> Value {
    // Do not poll while rendering. A full meter queue must not delay completion.
    while panel.completed.slots() == 0 {
        assert!(pcm.len() < 300_000);
        block(render, period, pcm);
    }
    panel.receive();
    // Advance the drain deadline without sleeping or relying on host scheduling.
    panel.done.as_mut().unwrap().ready = Instant::now();
    let result = read(panel);
    assert_eq!(result["packet"][11], 1.);
    assert_eq!(result["timing"]["min_block_frames"], period);
    assert_eq!(result["timing"]["max_block_frames"], period);
    assert_eq!(result["timing"]["blocks"], pcm.len() / period);
    let mut silent = [1.; 1024];
    let before = CALLS.get();
    render.fill(&mut silent, Duration::ZERO);
    assert_eq!(CALLS.get(), before, "heap traffic during device drain");
    assert_eq!(silent, [0.; 1024]);
    result
}

#[test]
fn countercurrent_records_astra_and_replays_bit_for_bit_at_both_periods() {
    let s = Score::parse(SCORE).unwrap();
    let document = s
        .arrange(s.revision(), &s.order()[..2])
        .unwrap()
        .json()
        .unwrap();
    for (period, rate) in [(512, 48000), (256, 44100)] {
        let (mut panel, mut render) = setup(start(period, "record", &document), rate).unwrap();
        let first = read(&mut panel);
        assert_eq!(first["packet"].as_array().unwrap().len(), 90);
        assert_eq!(first["packet"][58], 0.);
        assert_eq!(first["packet"][60], -1.);
        let a = [1572, 0, 0, 0, 1575, 0, 0, 0, 1572, 0, 0, 0, 0, 0, 0, 0];
        let b = [1584, 0, 0, 0, 0, 0, 1575, 0, 1572, 0, 0, 0, 0, 0, 0, 0];
        for cmd in [
            json!({"kind":"cue","mode":6,"pattern":134}),
            json!({"kind":"midiMode","mode":8,"figures":[{"bar":7,"packet":a},{"bar":9,"packet":b}]}),
            json!({"kind":"midi","status":144,"pitch":45,"velocity":94,"age_ms":0}),
            json!({"kind":"set","index":0,"value":210}),
            json!({"kind":"set","index":0,"value":360}),
            json!({"kind":"mix","index":6,"value":0.7}),
            json!({"kind":"answer","slot":1,"packet":a}),
        ] {
            panel.send(request(cmd)).unwrap();
        }
        let mut pcm = Vec::new();
        block(&mut render, period, &mut pcm);
        let status = read(&mut panel);
        assert_eq!(
            status["acks"],
            json!([
                {"pending":0.0,"ok":true,"bar":1,"answer":false},
                {"pending":0.0,"ok":true,"bar":1,"answer":true}
            ])
        );
        let p = &status["packet"];
        assert_eq!(p[58], period as f64);
        assert_eq!(p[63], 1.);
        assert_eq!(p[70], 0.7);
        assert_eq!(p[56], 1.);
        assert_eq!(p[57], 45.);
        assert_eq!(p[85], 1.);
        assert_eq!(p[86], 2.);
        panel
            .send(request(
                json!({"kind":"midi","status":128,"pitch":45,"velocity":0,"age_ms":0}),
            ))
            .unwrap();
        let result = finish(&mut panel, &mut render, period, &mut pcm);
        assert_eq!(result["timing"]["midi_rejected"], 0);
        let raw = result["take"].as_str().unwrap();
        let take = Take::parse(raw).unwrap();
        assert_eq!(take.rate(), rate);
        assert!(take.move_count() > 0 && take.mix_count() > 0 && take.monitor_count() >= 2);
        assert!(read(&mut panel)["take"].is_null());
        let (mut panel, mut render) = setup(start(period, "replay", raw), rate).unwrap();
        let mut replay = Vec::new();
        assert!(finish(&mut panel, &mut render, period, &mut replay)["take"].is_null());
        assert!(pcm.iter().any(|x| x.abs() > 0.01));
        assert_eq!(pcm.len(), replay.len());
        assert!(
            pcm.iter()
                .zip(replay)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
        let mut punch = start(period, "punch", raw);
        punch["punch"] = json!({"first":1,"last":1,"lane":1});
        punch["held"][1] = json!(0.91);
        assert!(
            setup(punch.clone(), 96000)
                .err()
                .unwrap()
                .contains("recording rate")
        );
        let (mut panel, mut render) = setup(punch, rate).unwrap();
        let result = finish(&mut panel, &mut render, period, &mut Vec::new());
        assert_eq!(result["packet"][17], 1.);
        assert_ne!(result["take"], raw);
        Take::parse(result["take"].as_str().unwrap()).unwrap();
    }
}

#[test]
fn stop_and_completion_are_independent_of_control_and_display_backlogs() {
    let (mut panel, mut render) = setup(start(256, "record", SCORE), 48000).unwrap();
    let mut pcm = Vec::new();
    block(&mut render, 256, &mut pcm);
    for _ in 0..QUEUE {
        panel
            .send(Request::Cue {
                mode: 1,
                pattern: 1,
            })
            .unwrap();
    }
    assert!(
        panel
            .send(Request::Cue {
                mode: 1,
                pattern: 1
            })
            .is_err()
    );
    panel.send(Request::Stop).unwrap();
    panel.signals.xruns.store(2, Relaxed);
    let result = finish(&mut panel, &mut render, 256, &mut pcm);
    assert_eq!(result["acks"].as_array().unwrap().len(), QUEUE);
    assert_eq!(result["misses"], 2);
    assert_eq!(result["timing"]["reported_xruns"], 2);
    assert_eq!(
        Take::parse(result["take"].as_str().unwrap())
            .unwrap()
            .stop_frame(),
        Some(256)
    );
}

#[test]
fn stale_requests_and_unsupported_buffer_sizes_cannot_start_audio() {
    let mut jam = Jam::default();
    assert!(
        jam.dispatch(&start(1024, "play", SCORE).to_string())
            .is_err()
    );
    assert!(jam.dispatch(r#"{"id":9,"kind":"read"}"#).is_err());
    jam.dispatch(r#"{"id":9,"kind":"close"}"#).unwrap();
    assert!(!jam.active());
}

#[cfg(target_os = "linux")]
#[test]
#[ignore = "Requires an isolated ALSA null device. This is a protocol check, not a hardware timing measurement."]
fn null_device_dispatch() {
    assert!(std::env::var_os("ALSA_CONFIG_PATH").is_some());
    let mut jam = Jam::default();
    for period in [512, 256] {
        let response = jam
            .dispatch(&start(period, "record", SCORE).to_string())
            .unwrap();
        let info: Value = serde_json::from_str(&response).unwrap();
        assert!(info["rate"].as_u64().unwrap() >= 44100);
        jam.dispatch(r#"{"id":2,"kind":"close"}"#).unwrap();
        assert!(jam.active());
        jam.dispatch(r#"{"id":1,"kind":"cue","mode":6,"pattern":134}"#)
            .unwrap();
        let mut stopped = false;
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            assert!(Instant::now() < deadline);
            let reply = jam.dispatch(r#"{"id":1,"kind":"read"}"#).unwrap();
            let reply: Value = serde_json::from_str(&reply).unwrap();
            if !stopped && reply["packet"][13].as_f64().unwrap() >= 2048. {
                jam.dispatch(r#"{"id":1,"kind":"stop"}"#).unwrap();
                stopped = true;
            }
            if reply["packet"][11] == 1. {
                assert!(stopped);
                let take = Take::parse(reply["take"].as_str().unwrap()).unwrap();
                assert!(take.stop_frame().is_some());
                assert_eq!(reply["timing"]["requested_frames"], period);
                assert_eq!(reply["timing"]["rate"], info["rate"]);
                break;
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        jam.dispatch(r#"{"id":1,"kind":"close"}"#).unwrap();
        assert!(!jam.active());
    }
}

#[test]
fn variable_device_blocks_preserve_midi_order_and_route_only_the_first_pair() {
    let Request::Start(s) = request(start(256, "play", SCORE)) else {
        panic!()
    };
    let (mut panel, mut render) = audio::prepare(&s, 96000, 4).unwrap();
    panel
        .send(request(json!({"kind":"cue","mode":6,"pattern":134})))
        .unwrap();
    panel
        .send(request(json!({"kind":"midiMode","mode":3})))
        .unwrap();
    let mut out = [1.; 4 * 1536];
    render.fill(&mut out, Duration::ZERO);
    for frame in out.as_chunks::<4>().0 {
        assert_eq!(frame[0], frame[1]);
        assert_eq!(&frame[2..], &[0., 0.]);
    }
    // The second estimate would put the next attack ahead of the first.
    for (pitch, age) in [(34, 0.), (40, 500.)] {
        panel
            .send(request(
                json!({"kind":"midi","status":144,"pitch":pitch,"velocity":99,"age_ms":age}),
            ))
            .unwrap();
    }
    render.fill(&mut out[..4 * 256], Duration::ZERO);
    let status = read(&mut panel);
    assert_eq!(status["packet"][57], 40.);
    assert_eq!(status["packet"][58], 256.);
    assert_eq!(status["packet"][61], 256.);
    assert_eq!(status["packet"][62], 1536.);
    assert_eq!(panel.signals.midi_rejected.load(Relaxed), 0);
    panel.send(request(json!({"kind":"cue","mode":4}))).unwrap();
    render.fill(&mut out[..4 * 256], Duration::ZERO);
    let status = read(&mut panel);
    assert_eq!(status["packet"][57], 0.);
    assert_eq!(status["acks"], json!([]));
}

#[test]
fn saturated_input_releases_after_queued_attacks_and_keeps_the_take() {
    let (mut panel, mut render) = setup(start(512, "record", SCORE), 48000).unwrap();
    let mut pcm = Vec::new();
    panel
        .send(Request::Cue {
            mode: 6,
            pattern: 134,
        })
        .unwrap();
    panel
        .send(request(json!({"kind":"midiMode","mode":8,"figures":[
            {"bar":7,"packet":[1572,0,0,0,1575,0,0,0,1572,0,0,0,0,0,0,0]}
        ]})))
        .unwrap();
    for _ in 0..QUEUE - 3 {
        panel
            .send(Request::Cue {
                mode: 1,
                pattern: 1,
            })
            .unwrap();
    }
    let attack = || Request::Midi {
        status: 144,
        pitch: 45,
        velocity: 97,
        age_ms: 0.,
    };
    let release = || Request::Midi {
        status: 128,
        pitch: 45,
        velocity: 0,
        age_ms: 0.,
    };
    panel.send(attack()).unwrap();
    for _ in 0..3 {
        panel.send(release()).unwrap();
    }
    block(&mut render, 512, &mut pcm);
    let report = read(&mut panel);
    assert_eq!(report["packet"][57], 0.);
    assert_eq!(report["packet"][85], 1.);
    assert_eq!(report["packet"][56], 1.);
    panel.send(attack()).unwrap();
    block(&mut render, 512, &mut pcm);
    assert_eq!(read(&mut panel)["packet"][57], 45.);
    panel.send(release()).unwrap();
    block(&mut render, 512, &mut pcm);
    panel.send(Request::Stop).unwrap();
    let result = finish(&mut panel, &mut render, 512, &mut pcm);
    assert_eq!(result["timing"]["midi_rejected"], 3);
    let take = Take::parse(result["take"].as_str().unwrap()).unwrap();
    let document: Value = serde_json::from_str(&take.json().unwrap()).unwrap();
    let notes = &document["monitor"];
    // The reserved all-off follows the original note on the same frame.
    assert_eq!(notes[0]["status"], 144);
    assert_eq!(notes[1]["status"], 0);
    assert_eq!(notes[0]["frame"], notes[1]["frame"]);
    assert_eq!(notes[2]["status"], 144);
    assert_eq!(notes[3]["status"], 128);
}
