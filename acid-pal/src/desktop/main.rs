//! The macOS application and a device-free installation check.
#[cfg(all(feature = "arrangement", any(target_os = "macos", test)))]
mod agent_link;
#[cfg(target_os = "macos")]
mod apple;
#[cfg(all(feature = "arrangement", test, target_os = "linux"))]
#[path = "apple/chain_transfer.rs"]
mod chain_transfer;
mod export;
#[cfg(all(feature = "arrangement", any(target_os = "macos", test)))]
mod jam;
#[cfg(all(feature = "arrangement", any(target_os = "macos", test)))]
mod ports;
mod session;

use acid_pal::{
    Transport,
    clock::Plan,
    score::{Score, Wave},
    studio,
};
use std::error::Error;

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() == Some(std::ffi::OsStr::new("--render-take")) {
        let (Some(input), Some(output), None) = (args.next(), args.next(), args.next()) else {
            return Err("Usage: acid-pal-studio --render-take performance.json output.wav".into());
        };
        let take = studio::Take::parse(&session::read_file(input.as_ref())?)?;
        export::render(&take, output.as_ref(), &Default::default())?;
        println!(
            "frames={} rate={} moves={}",
            take.frames(),
            take.rate(),
            take.move_count()
        );
        return Ok(());
    }
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--self-check")) {
        return self_check();
    }
    #[cfg(all(target_os = "macos", feature = "arrangement"))]
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--check-chain")) {
        return apple::check_chain();
    }
    #[cfg(target_os = "macos")]
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--check-dials")) {
        return apple::check_dials();
    }
    #[cfg(target_os = "linux")]
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--probe-stdio")) {
        return probe();
    }
    #[cfg(target_os = "macos")]
    return apple::launch();
    #[cfg(not(target_os = "macos"))]
    Err("The studio window requires macOS. Use --self-check for an offline comparison.".into())
}

// Linux integration tests use an isolated ALSA null device and the same JSON
// requests as the Mac window. The optional score path comes from the test driver.
#[cfg(target_os = "linux")]
fn probe() -> Result<(), Box<dyn Error>> {
    use std::io::{self, BufRead};
    let mut host = session::Session::new()?;
    for line in io::stdin().lock().lines() {
        let response = host.dispatch(&line?, |op| {
            let arg = match op {
                session::Picker::Open => 2,
                session::Picker::Save => 3,
                session::Picker::Wav => 4,
                session::Picker::Score => 5,
            };
            Ok(std::env::args_os().nth(arg).map(Into::into))
        });
        println!("{response}");
    }
    host.shutdown();
    eprintln!("{}", host.timing_report());
    Ok(())
}

fn self_check() -> Result<(), Box<dyn Error>> {
    let score = Score::parse(studio::EVOLUTION)?;
    for period in [512, 256] {
        let (mut output, mut panel) = studio::prepare(&score, Wave::Saw, 48000, 2, [None; 5])?;
        let mut reference = Transport::new(Plan::new(&score, 1, 48000)?.with_evolution_voice());
        let mut block = vec![0.; period * 2];
        let mut mono = vec![0.; period];
        while !reference.finished() {
            output.fill(&mut block);
            panel.read();
            for samples in mono.chunks_mut(128) {
                reference.fill(samples, 1);
            }
            if block
                .as_chunks::<2>()
                .0
                .iter()
                .zip(&mono)
                .any(|(pair, sample)| pair.map(f32::to_bits) != [sample.to_bits(); 2])
            {
                return Err("studio and reference voice differ".into());
            }
        }
        let result = panel.read();
        if !result.finished || result.frame != reference.position() {
            return Err("incomplete studio playback".into());
        }
        println!(
            "offline period={period} frames={} differing_frames=0",
            result.frame
        );
    }
    Ok(())
}
