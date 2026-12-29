//! A local project stores the original input and one immutable operation per file.
//! The sequence number is the project-wide operation ID, independent of score revisions.
use super::Result;
use acid_pal::score::{
    Score,
    branches::{Operation, Project, Record},
};
use std::{
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
};

pub(crate) struct Store {
    root: PathBuf,
    base: String,
    pub project: Project,
    pub records: Vec<Record>,
}

fn filename(id: usize) -> String {
    format!("{id:08}.json")
}

impl Store {
    pub fn init(root: &Path, input: &Path) -> Result<Self> {
        let source = fs::read_to_string(input)?;
        let score = Score::parse(&source)?;
        fs::create_dir(root)?;
        fs::create_dir(root.join("history"))?;
        let mut file = File::create_new(root.join("base.json"))?;
        file.write_all(source.as_bytes())?;
        file.sync_all()?;
        Ok(Self {
            root: root.into(),
            base: source,
            project: Project::new(score),
            records: Vec::new(),
        })
    }

    /// Read the original bytes for a portable song import, without normalising records.
    pub(crate) fn source(root: &Path) -> Result<(String, Vec<PathBuf>)> {
        let history = root.join("history");
        if !history.symlink_metadata()?.is_dir() {
            return Err("expected a project history directory".into());
        }
        let path = root.join("base.json");
        if !path.symlink_metadata()?.is_file() {
            return Err("expected a regular base score".into());
        }
        let base = fs::read_to_string(path)?;
        let mut files = Vec::new();
        for entry in fs::read_dir(&history)? {
            let entry = entry?;
            if entry.path().extension().is_some_and(|x| x == "json") {
                if !entry.file_type()?.is_file() {
                    return Err("expected a regular history file".into());
                }
                files.push(entry.file_name());
            }
        }
        files.sort();
        for (i, name) in files.iter().enumerate() {
            let id = i + 1;
            if *name != filename(id).as_str() {
                return Err(format!("invalid history, expected {}", filename(id)).into());
            }
        }
        Ok((
            base,
            files.into_iter().map(|name| history.join(name)).collect(),
        ))
    }

    pub fn open(root: &Path) -> Result<Self> {
        let (base, files) = Self::source(root)?;
        let mut project = Project::new(Score::parse(&base)?);
        let mut records = Vec::new();
        for (i, path) in files.iter().enumerate() {
            let id = i + 1;
            let record: Record = serde_json::from_slice(&fs::read(path)?)
                .map_err(|e| format!("invalid operation {id}: {e}"))?;
            record
                .check(&records)
                .map_err(|e| format!("invalid operation {id}: {e}"))?;
            project
                .apply(&record.operation)
                .map_err(|e| format!("cannot replay operation {id}: {e}"))?;
            records.push(record);
        }
        Ok(Self {
            root: root.into(),
            base,
            project,
            records,
        })
    }

    pub fn archive(&self) -> Result<acid_pal::score::studio::Archive> {
        let history = self
            .records
            .iter()
            .map(|r| serde_json::to_string_pretty(r).map(|s| s + "\n"))
            .collect::<std::result::Result<_, _>>()?;
        Ok(acid_pal::score::studio::Archive {
            base: self.base.clone(),
            history,
        })
    }

    /// A stray score export in history would prevent the next command from replaying it.
    pub fn check_output(&self, path: &Path) -> Result<()> {
        let parent = path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .unwrap_or(Path::new("."));
        if parent.canonicalize()? == self.root.join("history").canonicalize()? {
            return Err("choose an output outside the project history directory".into());
        }
        Ok(())
    }

    /// Consume the session so a lost race cannot leave an uncommitted head in use.
    pub fn commit(self, operation: Operation) -> Result<()> {
        let id = self.records.len() + 1;
        let entry = Record {
            version: 1,
            id,
            operation,
            agent: None,
        };
        let branch = entry.target().to_owned();
        let revision = self.publish(entry)?;
        println!("operation={id} branch={branch} revision={revision}");
        Ok(())
    }

    /// Publish a single validated record. Keep stdout exclusively for the caller.
    pub fn publish(mut self, entry: Record) -> Result<u64> {
        entry.check(&self.records)?;
        self.project.apply(&entry.operation)?;
        let revision = self.project.score(entry.target())?.revision();
        let id = entry.id;
        let payload = serde_json::to_string_pretty(&entry)? + "\n";
        publish(
            &self.root,
            &self.root.join("history").join(filename(id)),
            payload.as_bytes(),
        )?;
        Ok(revision)
    }
}

/// The destination becomes visible only after the complete file is on disk.
/// A competing writer cannot replace the winning entry.
pub(crate) fn publish(root: &Path, destination: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = root.join(format!(".pending-{}", std::process::id()));
    let mut file = File::create_new(&tmp)?;
    let result = (|| -> Result<()> {
        file.write_all(bytes)?;
        file.sync_all()?;
        match fs::hard_link(&tmp, destination) {
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                Err("project changed concurrently, inspect the latest revisions".into())
            }
            result => Ok(result?),
        }
    })();
    drop(file);
    let _ = fs::remove_file(&tmp);
    result
}
