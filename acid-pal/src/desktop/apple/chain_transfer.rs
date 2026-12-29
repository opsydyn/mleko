//! One bounded transfer at a time. The web page never gets a path or a file
//! handle. Every path here came from an AppKit picker, never a script message.
use std::{
    fs::{self, File},
    io::{Cursor, Read, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

pub(super) const CHUNK: usize = 768 * 1024;
pub(super) const MAX_SAVE: u64 = 2 * 1024 * 1024 * 1024;
const MAX_OPEN: u64 = 64 * 1024 * 1024;
const STALE: &str = "This file transfer has expired.";

#[derive(Default)]
pub(super) struct Transfers {
    id: u32,
    active: Option<Transfer>,
}

enum Transfer {
    Read { source: Box<dyn Read>, left: u64 },
    Write(Pending),
}

struct Pending {
    file: File,
    path: PathBuf,
    left: u64,
    committed: bool,
}

impl Pending {
    fn owns_path(&self) -> bool {
        matches!((self.file.metadata(), self.path.symlink_metadata()),
            (Ok(open), Ok(on_disk)) if (open.dev(), open.ino()) == (on_disk.dev(), on_disk.ino()))
    }
}

impl Drop for Pending {
    fn drop(&mut self) {
        // If someone moved another file into place during export, leave it alone.
        if !self.committed && self.owns_path() {
            let _ = fs::remove_file(&self.path);
        }
    }
}

impl Transfers {
    pub(super) fn busy(&self) -> bool {
        self.active.is_some()
    }

    fn start(&mut self, next: Transfer) -> Result<u32, &'static str> {
        if self.busy() {
            return Err("Wait for the current file transfer to finish.");
        }
        self.id = self.id.checked_add(1).ok_or("Reopen Chain Studio.")?;
        self.active = Some(next);
        Ok(self.id)
    }

    pub(super) fn cancel(&mut self, id: u32) {
        if id == self.id {
            self.active = None;
        }
    }

    pub(super) fn open(&mut self, path: &Path) -> Result<(u32, u64), &'static str> {
        let invalid = "Choose a regular JSON file up to 64 MiB.";
        if !path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("json"))
            || !path.symlink_metadata().is_ok_and(|m| m.is_file())
        {
            return Err(invalid);
        }
        let file = File::open(path).map_err(|_| invalid)?;
        let meta = file.metadata().map_err(|_| invalid)?;
        if !meta.is_file() || meta.len() > MAX_OPEN {
            return Err(invalid);
        }
        let size = meta.len();
        let id = self.start(Transfer::Read {
            source: Box::new(file),
            left: size,
        })?;
        Ok((id, size))
    }

    pub(super) fn handoff(&mut self, bytes: Vec<u8>) -> Result<u32, &'static str> {
        self.start(Transfer::Read {
            left: bytes.len() as u64,
            source: Box::new(Cursor::new(bytes)),
        })
    }

    pub(super) fn read(&mut self, id: u32) -> Result<(Vec<u8>, bool), &'static str> {
        if id != self.id {
            return Err(STALE);
        }
        let Some(Transfer::Read { mut source, left }) = self.active.take() else {
            return Err(STALE);
        };
        let mut bytes = vec![0; CHUNK.min(left as usize)];
        source
            .read_exact(&mut bytes)
            .map_err(|_| "Failed to read file.")?;
        let left = left - bytes.len() as u64;
        if left > 0 {
            self.active = Some(Transfer::Read { source, left });
        }
        Ok((bytes, left == 0))
    }

    pub(super) fn save(&mut self, path: PathBuf, size: u64) -> Result<u32, &'static str> {
        if size > MAX_SAVE {
            return Err("Exports are limited to 2 GiB.");
        }
        let file =
            File::create_new(&path).map_err(|_| "Choose a new filename in a writable folder.")?;
        self.start(Transfer::Write(Pending {
            file,
            path,
            left: size,
            committed: false,
        }))
    }

    pub(super) fn write(&mut self, id: u32, bytes: &[u8]) -> Result<bool, &'static str> {
        if id != self.id {
            return Err(STALE);
        }
        let Some(Transfer::Write(mut save)) = self.active.take() else {
            return Err(STALE);
        };
        if bytes.len() > CHUNK
            || bytes.len() as u64 > save.left
            || (bytes.is_empty() && save.left != 0)
        {
            return Err("Invalid export chunk.");
        }
        save.file
            .write_all(bytes)
            .map_err(|_| "Failed to write export.")?;
        save.left -= bytes.len() as u64;
        if save.left == 0 {
            save.file
                .sync_all()
                .map_err(|_| "Failed to finish export.")?;
            if !save.owns_path() {
                return Err("Export was moved or replaced while saving.");
            }
            save.committed = true;
            return Ok(true);
        }
        self.active = Some(Transfer::Write(save));
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_round_trip_has_no_overwrite_and_stale_handles_are_inert() {
        let dir = std::env::temp_dir().join(format!("acid-chain-transfer-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("chain.json");
        let mut files = Transfers::default();
        let id = files.save(path.clone(), CHUNK as u64 + 1).unwrap();
        assert!(!files.write(id, &vec![1; CHUNK]).unwrap());
        assert!(files.write(id, &[2]).unwrap());
        assert!(files.save(path.clone(), 12).is_err());
        let (next, size) = files.open(&path).unwrap();
        assert_eq!(size, CHUNK as u64 + 1);
        files.cancel(id);
        assert!(files.read(id).is_err());
        assert_eq!(files.read(next).unwrap(), (vec![1; CHUNK], false));
        assert_eq!(files.read(next).unwrap(), (vec![2], true));
        assert!(files.read(next).is_err());
        let linked = files.handoff(vec![42]).unwrap();
        assert_eq!(files.read(linked).unwrap(), (vec![42], true));

        let target = dir.join("take.wav");
        let id = files.save(target.clone(), 2).unwrap();
        assert!(files.write(id, &[0; 3]).is_err());
        assert!(!target.exists());
        let id = files.save(target.clone(), 2).unwrap();
        assert!(!files.write(id, &[1]).unwrap());
        files.cancel(id);
        assert!(!target.exists());
        let id = files.save(target.clone(), 2).unwrap();
        fs::rename(&path, &target).unwrap();
        assert!(files.write(id, &[1, 2]).is_err());
        assert_eq!(target.metadata().unwrap().len(), size);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reject_non_documents_oversize_and_truncated_input_and_clean_up_on_close() {
        let dir = std::env::temp_dir().join(format!("acid-chain-limits-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("source.json");
        let link = dir.join("outside.json");
        let target = dir.join("preview.zip");
        let mut files = Transfers::default();
        let source = File::create_new(&path).unwrap();
        source.set_len(MAX_OPEN + 1).unwrap();
        assert!(files.open(&path).is_err());
        source.set_len(20).unwrap();
        std::os::unix::fs::symlink(&path, &link).unwrap();
        assert!(files.open(&link).is_err());
        let (id, _) = files.open(&path).unwrap();
        source.set_len(1).unwrap();
        assert!(files.read(id).is_err());
        assert!(!files.busy());
        assert!(files.save(target.clone(), MAX_SAVE + 1).is_err());
        let id = files.save(target.clone(), 10).unwrap();
        assert!(!files.write(id, &[42]).unwrap());
        drop(files);
        assert!(!target.exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
