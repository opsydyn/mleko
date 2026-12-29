use acid_pal::score::Score;
use std::{fs, process::Command};

#[test]
fn file_to_mutation_to_wav_without_overwriting() {
    let dir = std::env::temp_dir().join(format!("acid-pal-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let score = dir.join("line.json");
    let wav = dir.join("audition.wav");
    let cli = || Command::new(env!("CARGO_BIN_EXE_acid-pal"));
    let mutate = || {
        cli()
            .args(["mutate", "compositions/ap-001/line.json"])
            .arg(&score)
            .args(["--seed", "303", "--expect", "0"])
            .output()
            .unwrap()
    };
    assert!(mutate().status.success());
    assert!(!mutate().status.success());
    let parsed = Score::parse(&fs::read_to_string(&score).unwrap()).unwrap();
    assert_eq!(parsed.revision(), 1);
    let render = || {
        cli()
            .arg("render")
            .arg(&score)
            .arg(&wav)
            .args(["--rate", "44100", "--loops", "2"])
            .output()
            .unwrap()
    };
    assert!(render().status.success());
    assert!(!render().status.success());
    let mut reader = hound::WavReader::open(&wav).unwrap();
    assert_eq!(reader.spec().channels, 1);
    assert_eq!(reader.spec().sample_rate, 44100);
    assert_eq!(reader.spec().bits_per_sample, 24);
    assert_eq!(
        reader.duration(),
        (44100. * 240. * 4. / 142.0_f64).round() as u32
    );
    let peak = reader
        .samples::<i32>()
        .map(|v| v.unwrap().abs())
        .max()
        .unwrap();
    assert!(peak > 0 && peak < 8388607);
    drop(reader);
    let square = dir.join("square.wav");
    let audition = |wave: &str| {
        cli()
            .arg("render")
            .arg(&score)
            .arg(&square)
            .args(["--rate", "44100", "--loops", "2", "--wave", wave])
            .output()
            .unwrap()
    };
    assert!(!audition("triangle").status.success());
    assert!(audition("square").status.success());
    assert_eq!(
        fs::metadata(&wav).unwrap().len(),
        fs::metadata(&square).unwrap().len()
    );
    assert_ne!(fs::read(&wav).unwrap(), fs::read(&square).unwrap());
    assert_eq!(
        Score::parse(&fs::read_to_string(&score).unwrap())
            .unwrap()
            .json()
            .unwrap(),
        parsed.json().unwrap()
    );
    fs::remove_file(square).unwrap();
    fs::remove_file(wav).unwrap();
    fs::remove_file(score).unwrap();
    fs::remove_dir(dir).unwrap();
}

#[test]
fn parity_checks_timing_file_set_and_each_byte() {
    use std::io::{Seek, SeekFrom, Write};

    let root = std::env::temp_dir().join(format!("acid-pal-parity-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let reference = root.join("reference");
    let candidate = root.join("candidate");
    let parity = |subcommand: &str| {
        let mut cli = Command::new(env!("CARGO_BIN_EXE_acid-pal"));
        cli.args(["parity", subcommand]).arg(&reference);
        cli
    };
    let compare = || parity("compare").arg(&candidate).output().unwrap();
    let fails = |message: &str| {
        let result = compare();
        let err = String::from_utf8(result.stderr).unwrap();
        assert!(!result.status.success() && err.contains(message), "{err}");
    };
    assert!(parity("capture").output().unwrap().status.success());
    assert!(!parity("capture").output().unwrap().status.success());
    let events = fs::read_to_string(reference.join("line.events.jsonl")).unwrap();
    assert!(events.starts_with(concat!(
        "[0,0,\"sweep\",[115,0.89,0.71,0.82],[355,0.89,0.71,0.82],74535]\n",
        "[0,0,\"note\",38,true,false]\n[756,2935,\"release\"]\n"
    )));
    let midi = fs::read_to_string(reference.join("line.midi.jsonl")).unwrap();
    assert!(midi.starts_with("[0,0,[250]]\n[0,0,[248]]\n[0,0,[144,38,120]]\n"));
    assert!(midi.ends_with("[6760563380,298141,[252]]\n"));

    fs::create_dir(&candidate).unwrap();
    fails("missing");
    for row in include_str!("parity-v1.sha256").lines() {
        let (_, name) = row.split_once("  ").unwrap();
        fs::copy(reference.join(name), candidate.join(name)).unwrap();
    }
    assert!(compare().status.success());
    let extra = candidate.join("unexpected.txt");
    fs::write(&extra, "extra").unwrap();
    fails("unexpected entry");
    fs::remove_file(extra).unwrap();

    let wav = candidate.join("direct.wav");
    let mut file = fs::File::options().write(true).open(&wav).unwrap();
    let offset = file.metadata().unwrap().len() - 1;
    let last = *fs::read(&wav).unwrap().last().unwrap();
    file.seek(SeekFrom::Start(offset)).unwrap();
    file.write_all(&[last ^ 1]).unwrap();
    fails(&format!("direct.wav byte {offset} "));
    file.set_len(offset).unwrap();
    fails("found EOF");
    drop(file);
    fs::remove_dir_all(root).unwrap();
}
