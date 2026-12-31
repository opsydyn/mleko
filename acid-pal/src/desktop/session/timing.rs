//! Same scripted gestures sent exclusively through the web protocol or split
//! between AppKit's direct session API and the web protocol. An optional second
//! test adds a JACK dummy clock. Neither test uses physical audio hardware.
use super::*;

// Cycle both inputs across every lane, sometimes at the same frame.
fn gesture(k: usize, index: usize) -> Option<f64> {
    (k % 17 != 16).then(|| match index {
        0 => 45. + ((k * 83) % 5600) as f64,
        3 => 60. + ((k * 37) % 1441) as f64,
        _ => ((k * 13) % 101) as f64 / 100.,
    })
}

fn pass(period: usize, split: bool) -> (String, Vec<u32>) {
    let mut session = Session::new().unwrap();
    let (mut output, panel) =
        studio::record(&session.score, Wave::Saw, 48000, 2, [None; 5]).unwrap();
    session.panel = panel;
    let frames = session.panel.frames as usize;
    let mut pcm = vec![0.; frames * 2];
    let mut costs = Vec::with_capacity(frames / period);
    let mut changes = 0;
    for (n, block) in pcm.chunks_exact_mut(period * 2).enumerate() {
        let frame = n * period;
        if frame.is_multiple_of(1024) {
            let k = frame / 1024;
            let mut turn = |index: usize, direct: bool| {
                let value = gesture(k, index);
                if direct {
                    session.edit(0, index, value).unwrap();
                } else {
                    let request = json!({"kind":"edit","epoch":0,"index":index,"value":value});
                    let reply = session.dispatch(&request.to_string(), |_| unreachable!());
                    let reply: Value = serde_json::from_str(&reply).unwrap();
                    assert!(reply["error"].is_null());
                    assert_eq!(reply["controls"], json!(session.dials().controls));
                    assert_eq!(reply["meter"]["frame"], frame);
                }
                let snapshot = session.dials();
                assert_eq!(snapshot.controls.held[index], value);
                assert_eq!(
                    snapshot.values[index],
                    value.unwrap_or(session.panel.last_read().values[index])
                );
            };
            if k.is_multiple_of(4) {
                turn((k + 1) % 5, false);
            }
            turn(k % 5, split);
            changes += 1;
        }
        // Measure only the block fill. Command parsing and memory allocation
        // happen outside the measured interval, just as in the studio.
        let start = Instant::now();
        output.fill(block);
        let ns = start.elapsed().as_nanos() as u64;
        costs.push(ns);
        if n % 8 == 0 {
            session.panel.read();
        }
    }
    let meter = session.panel.read();
    assert!(meter.finished && !meter.overflow);
    assert_eq!(meter.frame, frames as u64);
    let take = session.panel.take().unwrap().unwrap();
    assert!(take.move_count() > changes);
    costs.sort_unstable();
    let budget = period as u64 * 1_000_000_000 / 48000;
    println!(
        "control_check {}",
        json!({
            "period": period, "frames": frames, "rate": 48000,
            "input": if split { "web_and_native" } else { "web" },
            "moves": take.move_count(), "blocks": costs.len(),
            "budget_us": budget/1000, "p50_us": costs[costs.len()/2]/1000,
            "p99_us": costs[(costs.len()*99).div_ceil(100)-1]/1000,
            "max_us": costs.last().unwrap()/1000,
            "over_budget": costs.iter().filter(|&&ns| ns > budget).count()
        })
    );
    (
        take.json().unwrap(),
        pcm.into_iter().map(f32::to_bits).collect(),
    )
}

#[test]
fn shared_control_timing_and_recording() {
    let reference = pass(512, false);
    for (period, split) in [(512, true), (256, false), (256, true)] {
        let result = pass(period, split);
        assert!(result.0 == reference.0, "take changed at {period} frames");
        assert!(result.1 == reference.1, "PCM changed at {period} frames");
    }
}

/// The dummy JACK graph supplies the clock. The callback uses the actual studio
/// recorder but no system ports. Only examine the capture after deactivation.
#[cfg(feature = "jack")]
#[test]
#[ignore = "requires the dedicated server from tools/check-jack.sh --studio"]
fn paced_studio() {
    struct Xruns(u64);
    impl jack::NotificationHandler for Xruns {
        fn xrun(&mut self, _: &jack::Client) -> jack::Control {
            self.0 += 1;
            jack::Control::Continue
        }
    }

    struct Sink {
        output: studio::Renderer,
        pcm: Vec<f32>,
        cursor: usize,
        period: usize,
    }

    impl jack::ProcessHandler for Sink {
        fn process(&mut self, _: &jack::Client, scope: &jack::ProcessScope) -> jack::Control {
            if scope.n_frames() as usize != self.period {
                return jack::Control::Quit;
            }
            let end = self.cursor + 2 * self.period;
            if end <= self.pcm.len() {
                self.output.fill(&mut self.pcm[self.cursor..end]);
                self.cursor = end;
            }
            jack::Control::Continue
        }
    }

    let period = std::env::var("ACID_TEST_PERIOD")
        .unwrap()
        .parse::<usize>()
        .unwrap();
    assert!(matches!(period, 512 | 256));
    let (jack, _) =
        jack::Client::new("acid-pal-studio", jack::ClientOptions::NO_START_SERVER).unwrap();
    assert_eq!(jack.sample_rate(), 48000);
    assert_eq!(jack.buffer_size() as usize, period);
    let mut host = Session::new().unwrap();
    let (output, panel) = studio::record(&host.score, Wave::Saw, 48000, 2, [None; 5]).unwrap();
    host.panel = panel;
    let samples = host.panel.frames as usize * 2;
    let sink = Sink {
        output,
        pcm: vec![f32::NAN; samples],
        cursor: 0,
        period,
    };
    let running = jack.activate_async(Xruns(0), sink).unwrap();
    let deadline = Instant::now() + Duration::from_secs(80);
    let mut count = 0;
    let meter = loop {
        let native = count % 5;
        let web = (count + 1) % 5;
        host.edit(0, native, gesture(count, native)).unwrap();
        let message = json!({"kind":"edit","epoch":0,"index":web,"value":gesture(count, web)});
        let snapshot = host.dispatch(&message.to_string(), |_| unreachable!());
        let reply: Value = serde_json::from_str(&snapshot).unwrap();
        assert!(reply["error"].is_null());
        assert_eq!(reply["controls"], json!(host.dials().controls));
        let meter = host.panel.last_read();
        if meter.finished {
            break meter;
        }
        assert!(
            Instant::now() < deadline,
            "no completion at frame {}",
            meter.frame
        );
        count += 1;
        std::thread::sleep(Duration::from_millis(20));
    };
    let (_, xruns, capture) = running.deactivate().unwrap();
    assert_eq!(capture.cursor, samples);
    let take = host.panel.take().unwrap().unwrap();
    let (mut replay, _) = take.replay(48000, 2).unwrap();
    let mut block = [0.; 256];
    let mut different = 0;
    for expected in capture.pcm.chunks_exact(block.len()) {
        replay.fill(&mut block);
        different += expected
            .iter()
            .zip(&block)
            .filter(|(a, b)| a.to_bits() != b.to_bits())
            .count();
    }
    println!(
        "jack_studio {}",
        json!({
            "period":period, "rate":48000, "frames":meter.frame, "callbacks":meter.callbacks,
            "recorded_moves":take.move_count(), "xruns":xruns.0, "over_budget":meter.over_budget,
            "max_fill_us":meter.max_fill_us, "max_gap_us":meter.max_gap_us, "gaps_over_2x":meter.long_gaps,
            "replay_different_samples":different
        })
    );
    assert_eq!(different, 0);
    assert_eq!(xruns.0, 0, "missed JACK cycles");
    assert_eq!(meter.over_budget, 0, "missed renderer deadlines");
}
