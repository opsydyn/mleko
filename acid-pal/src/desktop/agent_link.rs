//! Read only new, published histories in the project selected with NSOpenPanel.
//! Match live-link.ts, including invalidation across kill and immediate resume.
use std::{
    collections::BTreeSet,
    fs::{self, File},
    io::{ErrorKind, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

const LIMIT: u64 = 64 * 1024 * 1024;
const OFF: &str = "MCP control changed or stopped. Link disconnected.";
const INVALID: &str = "Choose a local project with a regular agent-output folder.";

#[derive(Default)]
pub(super) struct AgentLink(Option<Watch>);
struct Watch {
    root: PathBuf,
    epoch: u64,
    seen: BTreeSet<String>,
}

fn generation(root: &Path) -> Result<u64, String> {
    let file = root.join(".mcp-control");
    match file.symlink_metadata() {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(0),
        Ok(m) if m.is_file() => (),
        _ => return Err(OFF.into()),
    }
    let mut f = File::open(file).map_err(|_| OFF)?;
    let last = f.seek(SeekFrom::End(-1)).map_err(|_| OFF)?;
    let mut byte = [0];
    f.read_exact(&mut byte).map_err(|_| OFF)?;
    if byte != *b"R" {
        return Err(OFF.into());
    }
    Ok(last + 1)
}

fn is_reply(name: &str) -> bool {
    let token = |s: &str| {
        !s.is_empty()
            && s.bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
    };
    name.strip_prefix("jam.")
        .and_then(|s| s.strip_suffix(".history.json"))
        .and_then(|s| s.split_once('.'))
        .is_some_and(|(a, b)| token(a) && token(b))
}

fn scan(root: &Path) -> Result<BTreeSet<String>, String> {
    let dir = root.join("agent-output");
    match dir.symlink_metadata() {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(BTreeSet::new()),
        Ok(m) if m.is_dir() => (),
        _ => return Err(INVALID.into()),
    }
    let mut names = BTreeSet::new();
    for entry in fs::read_dir(dir).map_err(|_| INVALID)? {
        let entry = entry.map_err(|_| INVALID)?;
        if let Ok(name) = entry.file_name().into_string()
            && is_reply(&name)
            && entry.file_type().is_ok_and(|t| t.is_file())
        {
            names.insert(name);
        }
    }
    Ok(names)
}

impl AgentLink {
    pub(super) fn clear(&mut self) {
        self.0 = None;
    }
    pub(super) fn choose(&mut self, root: PathBuf) -> Result<(), String> {
        self.clear();
        let root = root.canonicalize().map_err(|_| INVALID)?;
        if !root.is_dir() {
            return Err(INVALID.into());
        }
        self.0 = Some(Watch {
            epoch: generation(&root)?,
            seen: scan(&root)?,
            root,
        });
        Ok(())
    }
    pub(super) fn poll(&mut self, idle: bool) -> Result<Option<(String, Vec<u8>)>, String> {
        let watch = self.0.as_mut().ok_or("Select an MCP project.")?;
        let check = || {
            if !watch.root.symlink_metadata().is_ok_and(|m| m.is_dir())
                || generation(&watch.root)? != watch.epoch
            {
                return Err(String::from(OFF));
            }
            Ok(())
        };
        check()?;
        if !idle {
            return Ok(None);
        }
        let Some(name) = scan(&watch.root)?
            .into_iter()
            .find(|n| !watch.seen.contains(n))
        else {
            return Ok(None);
        };
        let path = watch.root.join("agent-output").join(&name);
        if !path.symlink_metadata().is_ok_and(|m| m.is_file())
            || path.canonicalize().map_err(|_| INVALID)? != path
        {
            return Err(INVALID.into());
        }
        let mut data = Vec::new();
        File::open(path)
            .and_then(|f| f.take(LIMIT + 1).read_to_end(&mut data))
            .map_err(|_| INVALID)?;
        if data.is_empty() || data.len() as u64 > LIMIT {
            return Err("Invalid live handoff size.".into());
        }
        check()?;
        watch.seen.insert(name.clone());
        Ok(Some((name, data)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn auto_link_ignores_old_files_waits_for_idle_and_honours_kill() {
        let root = std::env::temp_dir().join(format!(
            "acid-link-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let output = root.join("agent-output");
        fs::create_dir_all(&output).unwrap();
        fs::write(output.join("jam.old.1.history.json"), b"old").unwrap();
        let mut link = AgentLink::default();
        link.choose(root.clone()).unwrap();
        let new = "jam.Astra-6_3.2.history.json";
        fs::write(output.join(new), b"new").unwrap();
        fs::write(output.join("jam.invalid.history.json"), b"skip").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(output.join(new), output.join("jam.A.0.history.json")).unwrap();
        assert!(link.poll(false).unwrap().is_none());
        assert_eq!(
            link.poll(true).unwrap(),
            Some((new.into(), b"new".to_vec()))
        );
        assert!(link.poll(true).unwrap().is_none());
        fs::write(root.join(".mcp-control"), b"KR").unwrap();
        assert!(link.poll(false).is_err());
        link.choose(root.clone()).unwrap();
        fs::write(root.join(".mcp-control"), b"KRK").unwrap();
        assert!(link.poll(true).is_err());
        assert!(link.choose(root.clone()).is_err());
        link.clear();
        assert!(link.poll(true).is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
