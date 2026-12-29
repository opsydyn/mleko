#![cfg(feature = "jack")]
//! Use a private dummy server with monitor ports enabled. Record the actual
//! playback mix into preallocated memory and compare it after deactivation.
use acid_pal::{Transport, clock::Plan, score::Score};
use std::process::Command;

#[derive(Default)]
struct Xruns(u64);

impl jack::NotificationHandler for Xruns {
    fn xrun(&mut self, _: &jack::Client) -> jack::Control {
        self.0 += 1;
        jack::Control::Continue
    }
}

struct Monitor {
    port: jack::Port<jack::AudioIn>,
    pcm: Vec<f32>,
    end: usize,
    overflow: bool,
}

impl jack::ProcessHandler for Monitor {
    fn process(&mut self, _: &jack::Client, scope: &jack::ProcessScope) -> jack::Control {
        let input = self.port.as_slice(scope);
        let next = self.end + input.len();
        if next <= self.pcm.len() {
            self.pcm[self.end..next].copy_from_slice(input);
            self.end = next;
        } else {
            self.overflow = true;
        }
        jack::Control::Continue
    }
}

#[test]
#[ignore = "requires a private JACK dummy server with -m, plays the entire demo"]
fn playback_matches_offline() {
    let file = std::env::var("ACID_TEST_SCORE")
        .unwrap_or_else(|_| "compositions/ap-001/pressure.json".to_owned());
    let motion = std::env::var("ACID_TEST_MOTION").ok();
    let (client, _) =
        jack::Client::new("acid-pal-monitor", jack::ClientOptions::NO_START_SERVER).unwrap();
    let rate = client.sample_rate();
    let period = client.buffer_size();
    if let Ok(requested) = std::env::var("ACID_TEST_PERIOD") {
        assert_eq!(period, requested.parse::<u32>().unwrap());
        assert_eq!(rate, 48000);
    }
    let score = Score::parse(&std::fs::read_to_string(&file).unwrap()).unwrap();
    let plan = Plan::new(&score, 1, rate).unwrap();
    let fitted = std::env::var("ACID_TEST_FITTED").as_deref() == Ok("1");
    let evolution = std::env::var("ACID_TEST_EVOLUTION").as_deref() == Ok("1");
    let plan = if evolution {
        plan.with_evolution_voice()
    } else if fitted {
        plan.with_fitted_voice()
    } else {
        plan
    };
    let plan = match &motion {
        Some(path) => plan
            .with_motion(&std::fs::read_to_string(path).unwrap())
            .unwrap(),
        None => plan,
    };
    let n = plan.frames() as usize;
    let port = client
        .register_port("capture", jack::AudioIn::default())
        .unwrap();
    let name = port.name().unwrap();
    let monitor = Monitor {
        port,
        // Touch the capture pages before activation.
        pcm: vec![f32::NAN; n + rate as usize * 5],
        end: 0,
        overflow: false,
    };
    let receiver = client.activate_async(Xruns::default(), monitor).unwrap();
    receiver
        .as_client()
        .connect_ports_by_name("system:monitor_1", &name)
        .unwrap();
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_acid-pal"));
    cmd.args(["play", &file, "--buffer-frames", &period.to_string()]);
    if evolution {
        cmd.arg("--evolution");
    } else if fitted {
        cmd.arg("--fitted");
    }
    if let Some(path) = motion {
        cmd.args(["--motion", &path]);
    }
    let stream = std::env::var("ACID_TEST_STREAM").as_deref() == Ok("1");
    if stream {
        cmd.arg("--stream");
    }
    let result = cmd.output().unwrap();
    let (_, xruns, monitor) = receiver.deactivate().unwrap();
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    let report = String::from_utf8(result.stdout).unwrap();
    println!(
        "fitted={fitted} evolution={evolution} {report}monitor_xruns={}",
        xruns.0
    );
    assert!(!monitor.overflow);
    assert!(monitor.pcm[..monitor.end].iter().all(|x| x.is_finite()));
    let mut reference = vec![0.; n];
    Transport::new(plan).fill(&mut reference, 1);
    let start = |x: &[f32]| {
        x.iter()
            .position(|s| s.abs() > 1e-6)
            .expect("silent stream")
    };
    let offset = start(&monitor.pcm) - start(&reference);
    assert!(offset + n <= monitor.end);
    let errors = reference
        .iter()
        .zip(&monitor.pcm[offset..offset + n])
        .filter(|(a, b)| (*a - *b).abs() > f32::EPSILON)
        .count();
    println!("compared_frames={n} differing_frames={errors}");
    let resident = !stream && period <= 512 && n <= acid_pal::playback::MAX_RESIDENT_FRAMES;
    assert!(report.contains(&format!("resident={resident} ")));
    if resident {
        assert!(report.contains("refills=0 "));
    }
    assert_eq!(errors, 0);
    assert_eq!(xruns.0, 0);
    assert!(report.contains(&format!("min_frames={period} ")));
    assert!(report.contains(&format!("max_frames={period} ")));
    assert!(report.contains(&format!("callbacks={} ", n.div_ceil(period as usize))));
    assert!(
        report.contains("reported_xruns=0 ")
            && report.contains("over_budget=0 ")
            && report.contains("gaps_over_2x=0 ")
            && report.contains("interrupted=false ")
            && report.contains("rt_denied=false ")
            && report.contains("starved=false ")
    );
}
