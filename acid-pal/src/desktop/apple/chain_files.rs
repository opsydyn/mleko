//! The Chain page can request a picker, never a path. Only the most recent
//! picker or linked handoff can issue a transfer, invalidated on page teardown.
use super::chain_transfer::{CHUNK, MAX_SAVE, Transfers};
use crate::agent_link::AgentLink;
use objc2::AnyThread;
use objc2_app_kit::{
    NSModalResponseOK, NSOpenPanel, NSPasteboard, NSPasteboardTypeString, NSSavePanel,
};
use objc2_foundation::{
    MainThreadMarker, NSArray, NSData, NSDataBase64DecodingOptions, NSDataBase64EncodingOptions,
    NSString, ns_string,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    cell::{Cell, RefCell},
    path::{Path, PathBuf},
};

#[derive(Default)]
pub(super) struct Files {
    transfers: RefCell<Transfers>,
    link: RefCell<AgentLink>,
    picking: Cell<bool>,
    dirty: Cell<bool>,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum Request {
    Open {},
    Read { id: u32 },
    Save { name: String, size: u64 },
    Write { id: u32, data: String },
    Cancel { id: u32 },
    Link {},
    PollLink { idle: bool },
    Unlink {},
    Dirty { dirty: bool },
    CopyTiming { text: String },
}

impl Files {
    pub(super) fn reset(&self) {
        *self.transfers.borrow_mut() = Transfers::default();
        self.link.borrow_mut().clear();
        self.dirty.set(false);
        self.picking.set(false);
    }

    pub(super) fn warn(&self) -> bool {
        self.dirty.get() || self.picking.get() || self.transfers.borrow().busy()
    }

    // runModal can re-enter the main loop. Never hold a file or MIDI borrow
    // across a picker, or accept its result after the owning page went away.
    fn choose(
        &self,
        picker: impl FnOnce() -> Result<Option<PathBuf>, &'static str>,
    ) -> Result<Option<PathBuf>, &'static str> {
        if self.transfers.borrow().busy() || self.picking.replace(true) {
            return Err("Finish the current file operation first.");
        }
        let result = picker();
        if !self.picking.replace(false) {
            return Err("File operation cancelled.");
        }
        result
    }

    pub(super) fn dispatch(&self, mtm: MainThreadMarker, raw: &str) -> Result<String, String> {
        let command = (raw.len() <= 4 * CHUNK / 3 + 1024)
            .then(|| serde_json::from_str(raw).ok())
            .flatten()
            .ok_or("Invalid file command.")?;
        Ok(self.apply(mtm, command)?.to_string())
    }

    fn apply(&self, mtm: MainThreadMarker, command: Request) -> Result<Value, String> {
        match command {
            Request::Open {} => {
                if let Some(path) = self.choose(|| open_panel(mtm, false))? {
                    let name = path
                        .file_name()
                        .ok_or("Choose a JSON file.")?
                        .to_string_lossy();
                    let (id, size) = self.transfers.borrow_mut().open(&path)?;
                    return Ok(json!({ "id": id, "name": name, "size": size }));
                }
            }
            Request::Read { id } => {
                let (bytes, done) = self.transfers.borrow_mut().read(id)?;
                let data = NSData::with_bytes(&bytes)
                    .base64EncodedStringWithOptions(NSDataBase64EncodingOptions::empty());
                return Ok(json!({ "data": data.to_string(), "done": done }));
            }
            Request::Save { name, size } => {
                if size > MAX_SAVE {
                    return Err("Exports are limited to 2 GiB.".into());
                }
                if let Some(path) = self.choose(|| save_panel(mtm, &name))? {
                    let id = self.transfers.borrow_mut().save(path, size)?;
                    return Ok(json!({ "id": id }));
                }
            }
            Request::Write { id, data } => {
                let mut transfers = self.transfers.borrow_mut();
                let Some(bytes) = NSData::initWithBase64EncodedString_options(
                    NSData::alloc(),
                    &NSString::from_str(&data),
                    NSDataBase64DecodingOptions::empty(),
                ) else {
                    transfers.cancel(id);
                    return Err("Invalid base64 export chunk.".into());
                };
                let saved = transfers.write(id, &bytes.to_vec())?;
                return Ok(json!({ "saved": saved }));
            }
            Request::Cancel { id } => self.transfers.borrow_mut().cancel(id),
            Request::Link {} => {
                if let Some(path) = self.choose(|| open_panel(mtm, true))? {
                    self.link.borrow_mut().choose(path)?;
                    return Ok(json!({ "linked": true }));
                }
            }
            Request::PollLink { idle } => {
                let idle = idle && !self.picking.get() && !self.transfers.borrow().busy();
                if let Some((name, bytes)) = self.link.borrow_mut().poll(idle)? {
                    let size = bytes.len();
                    let id = self.transfers.borrow_mut().handoff(bytes)?;
                    return Ok(json!({ "id": id, "name": name, "size": size }));
                }
            }
            Request::Unlink {} => self.link.borrow_mut().clear(),
            Request::Dirty { dirty } => self.dirty.set(dirty),
            Request::CopyTiming { text } => {
                let pasteboard = NSPasteboard::generalPasteboard();
                pasteboard.clearContents();
                // SAFETY: the pasteboard type is an immutable AppKit constant.
                pasteboard.setString_forType(&NSString::from_str(&text), unsafe {
                    NSPasteboardTypeString
                });
            }
        }
        Ok(json!({}))
    }
}

fn open_panel(mtm: MainThreadMarker, project: bool) -> Result<Option<PathBuf>, &'static str> {
    let panel = NSOpenPanel::openPanel(mtm);
    panel.setCanChooseDirectories(project);
    panel.setCanChooseFiles(!project);
    panel.setAllowsMultipleSelection(false);
    if project {
        panel.setTitle(Some(ns_string!("Link an ACID PAL MCP project folder")));
    } else {
        panel.setTitle(Some(ns_string!("Open a Chain Studio JSON file")));
        #[allow(deprecated)]
        panel.setAllowedFileTypes(Some(&NSArray::from_slice(&[ns_string!("json")])));
    }
    selected(&panel)
}

fn save_panel(mtm: MainThreadMarker, name: &str) -> Result<Option<PathBuf>, &'static str> {
    let suggested = Path::new(name);
    let ext = suggested
        .extension()
        .and_then(|ext| ext.to_str())
        .ok_or("Missing extension.")?;
    if !matches!(ext, "json" | "mid" | "wav" | "zip")
        || name.len() > 255
        || name.contains(['/', ':', '\\'])
        || name.chars().any(char::is_control)
    {
        return Err("Invalid export filename.");
    }
    let panel = NSSavePanel::savePanel(mtm);
    panel.setTitle(Some(ns_string!("Save as a new Chain Studio file")));
    panel.setNameFieldStringValue(&NSString::from_str(name));
    #[allow(deprecated)]
    panel.setAllowedFileTypes(Some(&NSArray::from_slice(&[&*NSString::from_str(ext)])));
    let path = selected(&panel)?;
    if path
        .as_deref()
        .is_some_and(|p| p.extension() != suggested.extension())
    {
        return Err("Keep the original filename extension.");
    }
    Ok(path)
}

fn selected(panel: &NSSavePanel) -> Result<Option<PathBuf>, &'static str> {
    if panel.runModal() != NSModalResponseOK {
        return Ok(None);
    }
    panel
        .URL()
        .and_then(|url| url.to_file_path())
        .map(Some)
        .ok_or("Choose a local path.")
}
