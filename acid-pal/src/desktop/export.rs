//! Export only on a worker or in the offline CLI. Never write into a score path.
use super::session::Error;
use acid_pal::studio::Take;
use std::{
    fs::{self, File},
    io::{BufWriter, Write},
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering::Relaxed},
    },
    thread::{self, JoinHandle},
};

pub(super) struct Export {
    cancel: Arc<AtomicBool>,
    worker: JoinHandle<Result<(), Error>>,
}

impl Export {
    pub fn start(take: Arc<Take>, path: PathBuf) -> Result<Self, Error> {
        let cancel = Arc::new(AtomicBool::new(false));
        let flag = cancel.clone();
        let worker = thread::Builder::new()
            .name("Take export".into())
            .spawn(move || render(&take, &path, &flag))?;
        Ok(Self { cancel, worker })
    }
    pub fn cancel(&self) {
        self.cancel.store(true, Relaxed);
    }
    pub fn finished(&self) -> bool {
        self.worker.is_finished()
    }
    pub fn join(self) -> Result<(), Error> {
        self.worker
            .join()
            .map_err(|_| Error::Input("WAV export interrupted."))?
    }
}

fn write_new(
    path: &Path,
    extension: &str,
    write: impl FnOnce(&mut File) -> Result<(), Error>,
) -> Result<(), Error> {
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case(extension))
    {
        return Err(Error::Input("Use the suggested file extension."));
    }
    let mut file = File::create_new(path).map_err(|err| {
        if err.kind() == std::io::ErrorKind::AlreadyExists {
            Error::Input("File exists. Choose a new filename.")
        } else {
            Error::File(err)
        }
    })?;
    let result = write(&mut file).and_then(|_| Ok(file.sync_all()?));
    if result.is_err() {
        drop(file);
        let _ = fs::remove_file(path);
    }
    result
}

pub(super) fn save_score(score: &acid_pal::score::Score, path: &Path) -> Result<(), Error> {
    let text = score.json()?;
    write_new(path, "json", |file| Ok(writeln!(file, "{text}")?))
}

pub(super) fn save(take: &Take, path: &Path) -> Result<(), Error> {
    let text = take.json()?;
    write_new(path, "json", |file| Ok(writeln!(file, "{text}")?))
}

pub(super) fn render(take: &Take, path: &Path, cancel: &AtomicBool) -> Result<(), Error> {
    let (mut output, panel) = take.replay(take.rate(), 1)?;
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: take.rate(),
        bits_per_sample: 24,
        sample_format: hound::SampleFormat::Int,
    };
    write_new(path, "wav", |file| {
        let mut wav = hound::WavWriter::new(BufWriter::new(file), spec)?;
        let mut buffer = [0.; 1024];
        let mut left = panel.frames as usize;
        while left > 0 {
            if cancel.load(Relaxed) {
                return Err(Error::Input("WAV export cancelled."));
            }
            let n = left.min(buffer.len());
            output.fill(&mut buffer[..n]);
            for &sample in &buffer[..n] {
                if !sample.is_finite() || sample.abs() >= 1. {
                    return Err(Error::Input("Take exceeds the WAV output range."));
                }
                wav.write_sample((sample * 8_388_607.).round() as i32)?;
            }
            left -= n;
        }
        wav.finalize()?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use acid_pal::{
        score::{Score, Wave},
        studio,
    };

    #[test]
    fn cancelled_export_leaves_no_partial_file_and_take_can_still_be_saved() {
        let dir = std::env::temp_dir().join(format!("acid-pal-cancel-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let wav = dir.join("take.wav");
        let json = dir.join("take.json");
        let score = Score::parse(studio::EVOLUTION).unwrap();
        let (mut output, mut panel) =
            studio::record(&score, Wave::Saw, 48000, 1, [None; 5]).unwrap();
        output.fill(&mut [0.; 512]);
        panel.stop();
        output.fill(&mut [0.; 512]);
        let take = panel.take().unwrap().unwrap();
        assert!(render(&take, &wav, &AtomicBool::new(true)).is_err());
        assert!(!wav.exists());
        save(&take, &json).unwrap();
        assert!(save(&take, &json).is_err());
        assert!(render(&take, &json, &AtomicBool::new(false)).is_err());
        assert_eq!(
            Take::parse(&fs::read_to_string(&json).unwrap())
                .unwrap()
                .frames(),
            752
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
