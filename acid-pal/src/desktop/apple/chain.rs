//! The exact, self-contained Chain Studio page with a persistent website store.
//! The native bridge belongs only to its trusted main frame. All action handling
//! is on AppKit's thread, independent of both Core Audio callbacks.
use super::{Delegate, chain_files::Files};
use crate::{jam::Jam, ports::Ports};
use objc2::{DefinedClass, MainThreadOnly, rc::Retained, runtime::ProtocolObject};
use objc2_app_kit::{NSBackingStoreType, NSWindow, NSWindowStyleMask};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString, NSURL, ns_string};
use objc2_web_kit::{
    WKAudiovisualMediaTypes, WKContentWorld, WKNavigationAction, WKWebView, WKWebViewConfiguration,
    WKWebsiteDataStore,
};
use serde::Deserialize;
use std::cell::{Cell, RefCell};

pub(super) struct Window {
    pub(super) frame: Retained<NSWindow>,
    web: RefCell<Option<Retained<WKWebView>>>,
    allow_load: Cell<bool>,
    page: Retained<NSURL>,
    files: Files,
    jam: RefCell<Jam>,
    ports: RefCell<Ports>,
}

pub(super) fn is_command(raw: &str, expected: &str) -> bool {
    #[derive(Deserialize)]
    struct Command {
        kind: String,
    }
    serde_json::from_str::<Command>(raw).is_ok_and(|cmd| cmd.kind == expected)
}

impl Window {
    pub(super) fn new(owner: &Delegate) -> Result<Self, &'static str> {
        let path = owner
            .ivars()
            .resources
            .canonicalize()
            .map_err(|_| "Missing resources. Rebuild the application.")?
            .join("ACID-PAL-Chain.html");
        if !path.symlink_metadata().is_ok_and(|file| file.is_file()) {
            return Err("Missing ACID-PAL-Chain.html. Rebuild the application.");
        }
        let page = NSURL::from_file_path(path).ok_or("Invalid Chain Studio resource URL.")?;
        // SAFETY: AppKit main thread, window retained until application quit.
        let frame = unsafe {
            let window = NSWindow::initWithContentRect_styleMask_backing_defer(
                NSWindow::alloc(owner.mtm()),
                NSRect::new(NSPoint::new(0., 0.), NSSize::new(1280., 860.)),
                NSWindowStyleMask::Titled
                    | NSWindowStyleMask::Closable
                    | NSWindowStyleMask::Resizable
                    | NSWindowStyleMask::Miniaturizable,
                NSBackingStoreType::Buffered,
                false,
            );
            window.setReleasedWhenClosed(false);
            window
        };
        frame.setDelegate(Some(ProtocolObject::from_ref(owner)));
        frame.setTitle(ns_string!("ACID PAL — Chain Studio · Astra 6.3"));
        frame.setContentMinSize(NSSize::new(800., 560.));
        frame.center();
        Ok(Self {
            frame,
            page,
            web: RefCell::new(None),
            allow_load: Cell::new(false),
            files: Files::default(),
            jam: RefCell::default(),
            ports: RefCell::default(),
        })
    }

    pub(super) fn show(&self, owner: &Delegate) {
        if self.web.borrow().is_none() {
            let mtm = owner.mtm();
            // SAFETY: the app delegate outlives this view. The only file made
            // readable is the bundled page itself, including inline JS/WASM.
            unsafe {
                let config = WKWebViewConfiguration::new(mtm);
                // Permit user-initiated projection of the local Acid Man display.
                config.preferences().setElementFullscreenEnabled(true);
                config.setWebsiteDataStore(&WKWebsiteDataStore::defaultDataStore(mtm));
                config
                    .setMediaTypesRequiringUserActionForPlayback(WKAudiovisualMediaTypes::empty());
                for name in [
                    ns_string!("acidJam"),
                    ns_string!("acidPorts"),
                    ns_string!("acidFiles"),
                ] {
                    config
                        .userContentController()
                        .addScriptMessageHandlerWithReply_contentWorld_name(
                            ProtocolObject::from_ref(owner),
                            &WKContentWorld::pageWorld(mtm),
                            name,
                        );
                }
                let view = WKWebView::initWithFrame_configuration(
                    WKWebView::alloc(mtm),
                    self.frame.contentLayoutRect(),
                    &config,
                );
                view.setNavigationDelegate(Some(ProtocolObject::from_ref(owner)));
                *self.web.borrow_mut() = Some(view.clone());
                self.frame.setContentView(Some(&view));
                self.frame.setInitialFirstResponder(Some(&view));
                self.allow_load.set(true);
                view.loadFileURL_allowingReadAccessToURL(&self.page, &self.page);
            }
        }
        self.frame.makeKeyAndOrderFront(None);
    }

    pub(super) fn owns(&self, view: &WKWebView) -> bool {
        self.web.borrow().as_deref() == Some(view)
    }

    pub(super) fn allows(&self, view: &WKWebView, action: &WKNavigationAction) -> bool {
        // SAFETY: view and action supplied by WKNavigationDelegate. Never
        // navigate a live bridge to a different page, subframe or popup.
        self.owns(view)
            && unsafe {
                action
                    .targetFrame()
                    .is_some_and(|frame| frame.isMainFrame())
                    && action.request().URL().as_deref() == Some(&*self.page)
                    && self.allow_load.replace(false)
            }
    }

    pub(super) fn dispatch(
        &self,
        owner: &Delegate,
        view: &WKWebView,
        name: &NSString,
        raw: &str,
    ) -> Result<String, String> {
        // SAFETY: main frame from the WebKit script message delegate.
        if !self.owns(view) || unsafe { view.URL() }.as_deref() != Some(&*self.page) {
            return Err("Unknown Chain Studio page.".into());
        }
        match name.to_string().as_str() {
            "acidJam" => {
                if !owner
                    .ivars()
                    .session
                    .try_borrow()
                    .is_ok_and(|session| !session.needs_poll())
                    && is_command(raw, "start")
                {
                    return Err("Stop the performance session and finish any export first.".into());
                }
                self.jam.borrow_mut().dispatch(raw)
            }
            "acidPorts" => self.ports.borrow_mut().dispatch(raw),
            "acidFiles" => self.files.dispatch(owner.mtm(), raw),
            _ => Err("Unknown Chain Studio command.".into()),
        }
    }

    pub(super) fn copy_timing(&self) {
        if let Some(web) = self.web.borrow().as_ref() {
            // SAFETY: fixed code, no data or filenames interpolated.
            unsafe {
                web.evaluateJavaScript_completionHandler(
                    ns_string!("window.dispatchEvent(new Event('acid-copy-timing')); void 0"),
                    None,
                );
            }
        }
    }

    pub(super) fn active(&self) -> bool {
        self.jam.borrow().active()
    }

    pub(super) fn warn(&self) -> bool {
        self.files.warn() || self.active()
    }

    fn reset(&self) {
        self.jam.borrow_mut().shutdown();
        self.ports.borrow_mut().shutdown();
        self.files.reset();
    }

    pub(super) fn crashed(&self, view: &WKWebView) {
        self.reset();
        self.allow_load.set(true);
        // SAFETY: load the trusted page again with no active MIDI or output.
        unsafe {
            view.loadFileURL_allowingReadAccessToURL(&self.page, &self.page);
        }
    }

    pub(super) fn close(&self) {
        self.allow_load.set(false);
        let view = self.web.borrow_mut().take();
        self.reset();
        if let Some(view) = view {
            // SAFETY: the page has lost its message authority. Drop the view
            // and any Web Audio previews along with the native streams.
            unsafe {
                view.setNavigationDelegate(None);
                view.stopLoading();
                view.setAllMediaPlaybackSuspended_completionHandler(true, None);
            }
            self.frame.setInitialFirstResponder(None);
            self.frame.setContentView(None);
            self.frame.orderOut(None);
        }
    }
}

// Exercise the installed WKWebView, WebAssembly mount and every reply handler
// without selecting a device or a project. No playback, writes or MIDI scan.
impl Window {
    pub(super) fn check(&self) -> Result<(), Box<dyn std::error::Error>> {
        use block2::RcBlock;
        use objc2::{rc::autoreleasepool, runtime::AnyObject};
        use objc2_foundation::{NSDate, NSError, NSRunLoop};
        use std::{
            rc::Rc,
            time::{Duration, Instant},
        };

        let web = self
            .web
            .borrow()
            .clone()
            .ok_or("Open Chain Studio first.")?;
        let deadline = Instant::now() + Duration::from_secs(35);
        let spin = || {
            autoreleasepool(|_| {
                NSRunLoop::mainRunLoop().runUntilDate(&NSDate::dateWithTimeIntervalSinceNow(0.05))
            });
        };
        // SAFETY: check runs on the AppKit thread, with a retained view.
        while self.allow_load.get()
            || unsafe { web.isLoading() || web.URL().as_deref() != Some(&*self.page) }
        {
            if Instant::now() >= deadline {
                return Err("WebKit did not load the bundled Chain Studio page.".into());
            }
            spin();
        }
        let result = Rc::new(RefCell::new(None));
        let reply = result.clone();
        let done = RcBlock::new(move |value: *mut AnyObject, error: *mut NSError| {
            // SAFETY: these nullable WebKit objects are valid during completion.
            let status = if let Some(error) = unsafe { error.as_ref() } {
                error.localizedDescription().to_string()
            } else {
                unsafe { value.as_ref() }
                    .and_then(|v| v.downcast_ref::<NSString>())
                    .map_or_else(|| "No check result.".into(), |s| s.to_string())
            };
            *reply.borrow_mut() = Some(status);
        });
        // SAFETY: only our loaded local main frame, fixed code, no arguments.
        unsafe {
            web.callAsyncJavaScript_arguments_inFrame_inContentWorld_completionHandler(
                &NSString::from_str(CHECK),
                None,
                None,
                &WKContentWorld::pageWorld(web.mtm()),
                Some(&done),
            );
        }
        while result.borrow().is_none() {
            if Instant::now() >= deadline {
                return Err("Chain Studio did not mount or its bridge timed out.".into());
            }
            spin();
        }
        match result.borrow().as_deref() {
            Some("ok") => println!("Chain Studio local recovery available."),
            Some("storage") => {
                eprintln!("Local recovery unavailable. Save Chain Studio projects to files.")
            }
            other => {
                return Err(
                    format!("WebKit check failed: {}", other.unwrap_or("empty result")).into(),
                );
            }
        }
        println!("Chain Studio WebAssembly, Effect Knobs and all three native bridges passed.");
        Ok(())
    }
}

const CHECK: &str = r#"
const controls = ['perform', 'edit', 'review', 'play', 'stop', 'record', 'jamKeys', 'momentMark',
                  'large', 'small', 'timing']
while (!controls.every(id => document.querySelector('.' + id + ' button')) ||
       !['astraStrip', 'playerStrip'].every(strip =>
           document.querySelectorAll('.' + strip + ' [role=slider]').length === 6)) {
    if (document.getElementById('app')?.textContent.includes('WebAssembly enabled'))
        return 'WebAssembly failed to initialize'
    await new Promise(resolve => setTimeout(resolve, 100))
}
const {acidJam, acidPorts, acidFiles} = window.webkit.messageHandlers
const replies = await Promise.all([
    acidJam.postMessage(JSON.stringify({kind:'close', id:0})),
    acidPorts.postMessage(JSON.stringify({op:'close', session:0})),
    acidFiles.postMessage(JSON.stringify({kind:'cancel', id:0})),
])
if (replies.join('|') !== '{}|null|{}') return 'Invalid native bridge replies'
try {
    return await new Promise(resolve => {
        const request = indexedDB.open('acid-pal-chain', 1)
        request.onupgradeneeded = () => request.transaction.abort()
        request.onerror = request.onblocked = () => resolve('storage')
        request.onsuccess = () => {
            resolve(request.result.objectStoreNames.contains('snapshots') ? 'ok' : 'storage')
            request.result.close()
        }
        setTimeout(() => resolve('storage'), 3000)
    })
} catch { return 'storage' }
"#;
