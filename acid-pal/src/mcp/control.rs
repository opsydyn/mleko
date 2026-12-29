//! A human-only stop switch shared by all stdio processes on a project.
//! Only final publications take a lock. Synthesis never holds it.
use crate::{Result, branch::store};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Seek, SeekFrom, Write},
    path::Path,
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct Switch {
    pub enabled: bool,
    epoch: u64,
}

const CONTROL: &str = ".mcp-control";

fn lock(root: &Path) -> Result<File> {
    let base = if root.join("project.json").try_exists()? {
        root.join("project.json")
    } else {
        root.join("base.json")
    };
    if !base.symlink_metadata()?.is_file() {
        return Err("expected a regular project file".into());
    }
    let file = File::open(base)?;
    file.lock()?;
    Ok(file)
}

impl Switch {
    // Each local kill / resume appends one byte. The length is a generation
    // number, so even an immediate resume invalidates an in-flight render.
    pub fn read(root: &Path) -> Result<Self> {
        let path = root.join(CONTROL);
        match path.symlink_metadata() {
            Err(e) if e.kind() == ErrorKind::NotFound => {
                return Ok(Self {
                    enabled: true,
                    epoch: 0,
                });
            }
            Ok(m) if !m.is_file() => return Err("invalid MCP control file".into()),
            result => result?,
        };
        let mut file = File::open(path)?;
        let epoch = file.seek(SeekFrom::End(0))?;
        let mut flag = [0];
        if epoch > 0 {
            file.seek(SeekFrom::Start(epoch - 1))?;
            file.read_exact(&mut flag)?;
        }
        Ok(Self {
            epoch,
            enabled: flag[0] == b'R',
        })
    }

    pub fn set(root: &Path, enabled: bool) -> Result<()> {
        let _guard = lock(root)?;
        let status = Self::read(root)?;
        if status.enabled != enabled {
            let mut file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(root.join(CONTROL))?;
            file.write_all(if enabled { b"R" } else { b"K" })?;
            file.sync_all()?;
        }
        Ok(())
    }

    pub fn check(&self, root: &Path) -> Result<()> {
        if !self.enabled || *self != Self::read(root)? {
            return Err(
                "agent control stopped locally, inspect the project before retrying".into(),
            );
        }
        Ok(())
    }

    pub fn guard(&self, root: &Path) -> Result<File> {
        let guard = lock(root)?;
        self.check(root)?;
        Ok(guard)
    }

    /// Agent callers cannot specify filesystem paths. Immutable file names
    /// are derived from numeric journal positions and the export type.
    pub fn artifact(
        &self,
        root: &Path,
        history: usize,
        name: &str,
        bytes: &[u8],
    ) -> Result<String> {
        let _guard = self.guard(root)?;
        let next = format!("{:08}.json", history + 1);
        for entries in ["history", "changes"] {
            if root.join(entries).join(&next).try_exists()? {
                return Err("history changed while preparing the export, inspect again".into());
            }
        }
        let folder = root.join("agent-output");
        match fs::create_dir(&folder) {
            Err(e) if e.kind() == ErrorKind::AlreadyExists => (),
            result => result?,
        }
        if !folder.symlink_metadata()?.is_dir() {
            return Err("expected a regular output directory".into());
        }
        let path = folder.join(name);
        match path.symlink_metadata() {
            Ok(m) if m.is_file() && m.len() == bytes.len() as u64 && fs::read(&path)? == bytes => {}
            Ok(_) => return Err("refusing to replace a different output".into()),
            Err(e) if e.kind() == ErrorKind::NotFound => store::publish(root, &path, bytes)?,
            Err(e) => return Err(e.into()),
        }
        Ok(path.display().to_string())
    }
}

#[test]
fn kill_and_immediate_resume_invalidate_in_flight_exports() -> Result<()> {
    let root = std::env::temp_dir().join(format!("acid-pal-epoch-{}", std::process::id()));
    store::Store::init(&root, Path::new("compositions/ap-001/line.json"))?;
    // Pause just before publication. No dependence on synthesis speed or thread sleeps.
    let pending = Switch::read(&root)?;
    Switch::set(&root, false)?;
    let stopped = Switch::read(&root)?;
    Switch::set(&root, true)?;
    for stale in [pending, stopped] {
        assert!(stale.check(&root).is_err());
        assert!(stale.artifact(&root, 0, "test.json", b"{}").is_err());
    }
    assert!(!root.join("agent-output").exists());
    let fresh = Switch::read(&root)?;
    let file = fresh.artifact(&root, 0, "test.json", b"{}")?;
    assert_eq!(fs::read(file)?, b"{}");
    // A human edit during a new render also invalidates its snapshot.
    fs::write(root.join("history/00000001.json"), b"{}")?;
    assert!(fresh.artifact(&root, 0, "next.json", b"{}").is_err());
    assert!(!root.join("agent-output/next.json").exists());
    fs::remove_dir_all(&root)?;
    Ok(())
}
