//! AppKit studio with a local WebKit panel and a native performance panel.
#![deny(unsafe_op_in_unsafe_fn)]
mod dials;
use super::session::{Controls, Error, Picker, Session};
use block2::{DynBlock, RcBlock};
use objc2::{
    DefinedClass, MainThreadOnly, define_class, msg_send,
    rc::{Retained, Weak},
    runtime::{AnyObject, ProtocolObject},
    sel,
};
use objc2_app_kit::{
    NSAlert, NSAlertSecondButtonReturn, NSApplication, NSApplicationActivationPolicy,
    NSApplicationDelegate, NSApplicationTerminateReply, NSBackingStoreType, NSMenu, NSMenuItem,
    NSModalResponseOK, NSOpenPanel, NSPasteboard, NSPasteboardTypeString, NSSavePanel, NSWindow,
    NSWindowDelegate, NSWindowStyleMask,
};
use objc2_foundation::{
    MainThreadMarker, NSArray, NSError, NSNotification, NSObject, NSObjectProtocol, NSPoint,
    NSRect, NSRunLoop, NSRunLoopCommonModes, NSSize, NSString, NSTimer, ns_string,
};
use objc2_web_kit::{
    WKContentWorld, WKNavigationAction, WKNavigationActionPolicy, WKNavigationDelegate,
    WKScriptMessage, WKScriptMessageHandlerWithReply, WKUserContentController, WKWebView,
    WKWebViewConfiguration, WKWebsiteDataStore,
};
use std::{
    cell::{Cell, OnceCell, RefCell},
    path::PathBuf,
    ptr::null_mut,
};

struct State {
    session: RefCell<Session>,
    closing: Cell<bool>,
    window: OnceCell<Retained<NSWindow>>,
    web: OnceCell<Retained<WKWebView>>,
    notifying: Cell<bool>,
    pending: Cell<Option<Controls>>,
    pending_studio: Cell<Option<String>>,
    dials: OnceCell<dials::Window>,
    resources: PathBuf,
    html: Retained<NSString>,
}

fn pick(mtm: MainThreadMarker, op: Picker) -> Result<Option<PathBuf>, Error> {
    if !matches!(op, Picker::Open) {
        let panel = NSSavePanel::savePanel(mtm);
        let (title, filename, ext) = if matches!(op, Picker::Save) {
            (
                ns_string!("Save performance as a new file"),
                ns_string!("Performance.take.json"),
                ns_string!("json"),
            )
        } else if matches!(op, Picker::Score) {
            (
                ns_string!("Save edited score as a new file"),
                ns_string!("Pattern.json"),
                ns_string!("json"),
            )
        } else {
            (
                ns_string!("Export performance as a new file"),
                ns_string!("Performance.wav"),
                ns_string!("wav"),
            )
        };
        panel.setTitle(Some(title));
        panel.setNameFieldStringValue(filename);
        #[allow(deprecated)]
        panel.setAllowedFileTypes(Some(&NSArray::from_slice(&[ext])));
        if panel.runModal() != NSModalResponseOK {
            return Ok(None);
        }
        return panel
            .URL()
            .and_then(|u| u.to_file_path())
            .map(Some)
            .ok_or(Error::Input("Choose a local file."));
    }
    let panel = NSOpenPanel::openPanel(mtm);
    panel.setTitle(Some(ns_string!("Open an ACID PAL score or performance")));
    panel.setCanChooseDirectories(false);
    panel.setCanChooseFiles(true);
    panel.setAllowsMultipleSelection(false);
    #[allow(deprecated)]
    panel.setAllowedFileTypes(Some(&NSArray::from_slice(&[ns_string!("json")])));
    if panel.runModal() != NSModalResponseOK {
        return Ok(None);
    }
    panel
        .URL()
        .and_then(|u| u.to_file_path())
        .map(Some)
        .ok_or(Error::Input("Choose a local JSON file."))
}

define_class!(
    // SAFETY: NSObject has no subclassing requirements. All ivars stay on the main thread.
    #[unsafe(super = NSObject)]
    #[thread_kind = MainThreadOnly]
    #[ivars = State]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    impl Delegate {
        #[unsafe(method(acidRefresh:))]
        fn refresh(&self, _: &NSTimer) {
            // This is a display refresh only. Core Audio owns musical time.
            if self.ivars().session.try_borrow().is_ok_and(|session| session.needs_poll()) {
                self.native_command(r#"{"kind":"poll"}"#);
            }
        }

        #[unsafe(method(acidShowDials:))]
        fn show_dials(&self, _: &NSMenuItem) {
            if let Err(message) = self.toggle_dials() {
                let alert = NSAlert::new(self.mtm());
                alert.setMessageText(ns_string!("Native panel unavailable"));
                alert.setInformativeText(&NSString::from_str(message));
                alert.runModal();
            }
        }

        #[unsafe(method(acidCopyTimingReport:))]
        fn copy_timing(&self, _: &NSMenuItem) {
            if let Ok(session) = self.ivars().session.try_borrow() {
                let report = NSString::from_str(&session.timing_report().to_string());
                let pasteboard = NSPasteboard::generalPasteboard();
                pasteboard.clearContents();
                // SAFETY: this is AppKit's immutable plain-text type constant.
                pasteboard.setString_forType(&report, unsafe { NSPasteboardTypeString });
            }
        }
    }

    unsafe impl NSWindowDelegate for Delegate {
        #[unsafe(method(windowShouldClose:))]
        fn should_close(&self, _: &NSWindow) -> bool {
            let confirmed = self.confirm_close();
            if confirmed && let Some(dials) = self.ivars().dials.get() {
                dials.hide();
            }
            confirmed
        }
    }

    unsafe impl NSApplicationDelegate for Delegate {
        #[unsafe(method(applicationShouldTerminate:))]
        fn should_terminate(&self, _: &NSApplication) -> NSApplicationTerminateReply {
            if self.confirm_close() {
                NSApplicationTerminateReply::TerminateNow
            } else {
                NSApplicationTerminateReply::TerminateCancel
            }
        }

        #[unsafe(method(applicationDidFinishLaunching:))]
        fn launched(&self, _: &NSNotification) {
            self.open_window();
            // SAFETY: the selector above accepts an NSTimer. The app owns
            // the delegate for this main run loop, including drag tracking.
            unsafe {
                let timer = NSTimer::timerWithTimeInterval_target_selector_userInfo_repeats(
                    0.05, self, sel!(acidRefresh:), None, true);
                NSRunLoop::mainRunLoop().addTimer_forMode(&timer, NSRunLoopCommonModes);
            }
        }

        #[unsafe(method(applicationShouldTerminateAfterLastWindowClosed:))]
        fn quit_after_close(&self, _: &NSApplication) -> bool {
            true
        }

        #[unsafe(method(applicationWillTerminate:))]
        fn terminating(&self, _: &NSNotification) {
            if let Ok(mut session) = self.ivars().session.try_borrow_mut() {
                session.shutdown();
            }
        }
    }

    unsafe impl WKScriptMessageHandlerWithReply for Delegate {
        #[unsafe(method(userContentController:didReceiveScriptMessage:replyHandler:))]
        unsafe fn receive(
            &self,
            _: &WKUserContentController,
            message: &WKScriptMessage,
            reply: &DynBlock<dyn Fn(*mut AnyObject, *mut NSString)>,
        ) {
            // SAFETY: WebKit supplies a live message and block for the duration
            // of this call. Reply exactly once, synchronously, with a retained string.
            let body = unsafe { message.body() };
            let accepted = unsafe { message.frameInfo().isMainFrame() };
            if accepted
                && let Some(text) = body.downcast_ref::<NSString>()
                && let Ok(mut session) = self.ivars().session.try_borrow_mut()
            {
                let result = session.dispatch(&text.to_string(), |op| pick(self.mtm(),op));
                let state = session.dials();
                drop(session);
                if let Some(dials) = self.ivars().dials.get() {
                    dials.sync(state, &result);
                }
                let value = NSString::from_str(&result);
                reply.call((Retained::as_ptr(&value).cast_mut().cast(), null_mut()));
                return;
            }
            let error = NSString::from_str("Studio unavailable.");
            reply.call((null_mut(), Retained::as_ptr(&error).cast_mut()));
        }
    }

    unsafe impl WKNavigationDelegate for Delegate {
        #[unsafe(method(webView:decidePolicyForNavigationAction:decisionHandler:))]
        unsafe fn policy(
            &self,
            _: &WKWebView,
            action: &WKNavigationAction,
            reply: &DynBlock<dyn Fn(WKNavigationActionPolicy)>,
        ) {
            // SAFETY: the incoming action is valid throughout the delegate call.
            let local = unsafe { action.request() }
                .URL()
                .and_then(|url| url.absoluteString())
                .is_some_and(|url| url.to_string() == "about:blank");
            reply.call((if local {
                WKNavigationActionPolicy::Allow
            } else {
                WKNavigationActionPolicy::Cancel
            },));
        }

        #[unsafe(method(webViewWebContentProcessDidTerminate:))]
        unsafe fn crashed(&self, view: &WKWebView) {
            if let Ok(mut session) = self.ivars().session.try_borrow_mut() {
                session.shutdown();
            }
            // SAFETY: use only the immutable bundled page. Never restart audio.
            unsafe { view.loadHTMLString_baseURL(&self.ivars().html, None) };
        }
    }
);

impl Delegate {
    fn toggle_dials(&self) -> Result<(), &'static str> {
        let state = self.ivars();
        let main = state.window.get().ok_or("Open the studio first.")?;
        let (current, snapshot) = self
            .native_command(r#"{"kind":"poll"}"#)
            .ok_or("Close the file dialog first.")?;
        if state.dials.get().is_none() {
            let panel = dials::Window::new(self, current, &snapshot)?;
            let _ = state.dials.set(panel);
        }
        if let Some(panel) = state.dials.get() {
            panel.toggle(main, current, &snapshot);
        }
        Ok(())
    }

    fn native_command(&self, raw: &str) -> Option<(super::session::Dials, String)> {
        let mut session = self.ivars().session.try_borrow_mut().ok()?;
        let result = session.dispatch(raw, |op| pick(self.mtm(), op));
        let state = session.dials();
        drop(session);
        if let Some(window) = self.ivars().dials.get() {
            window.sync(state, &result);
        }
        self.ivars().pending_studio.set(Some(result.clone()));
        self.deliver();
        Some((state, result))
    }

    fn notify_controls(&self, controls: Controls) {
        self.ivars().pending.set(Some(controls));
        self.deliver();
    }

    // Bound delivery to one in-flight message, the last frame and the
    // last knob state. A slow page cannot accumulate timer or pointer events.
    fn deliver(&self) {
        let state = self.ivars();
        let Some(web) = state.web.get() else { return };
        if state.notifying.get() {
            return;
        }
        let mut code = String::new();
        if let Some(snapshot) = state.pending_studio.take() {
            // Filenames and error text are data. Encode the whole message as
            // one JSON string literal before letting the page parse the JSON.
            let encoded = serde_json::json!(snapshot);
            code.push_str(&format!(
                "window.dispatchEvent(new CustomEvent('acid-studio',{{detail:JSON.parse({encoded})}}));"
            ));
        }
        if let Some(controls) = state.pending.take() {
            let data = serde_json::json!(controls);
            code.push_str(&format!(
                "window.dispatchEvent(new CustomEvent('acid-controls',{{detail:{data}}}));"
            ));
        }
        if code.is_empty() {
            return;
        }
        code.push_str("void 0");
        state.notifying.set(true);
        let owner = Weak::new(self);
        let done = RcBlock::new(move |_: *mut AnyObject, _: *mut NSError| {
            if let Some(owner) = owner.load() {
                owner.ivars().notifying.set(false);
                owner.deliver();
            }
        });
        // SAFETY: our own non-navigable WKWebView on the AppKit thread.
        unsafe {
            web.evaluateJavaScript_completionHandler(&NSString::from_str(&code), Some(&done))
        };
    }

    fn confirm_close(&self) -> bool {
        if self.ivars().closing.get() {
            return true;
        }
        let Ok(session) = self.ivars().session.try_borrow() else {
            return false;
        };
        let Some(warning) = session.close_warning() else {
            return true;
        };
        drop(session);
        let alert = NSAlert::new(self.mtm());
        alert.setMessageText(ns_string!("Close ACID PAL?"));
        alert.setInformativeText(&NSString::from_str(warning));
        alert.addButtonWithTitle(ns_string!("Cancel"));
        alert.addButtonWithTitle(ns_string!("Close"));
        let close = alert.runModal() == NSAlertSecondButtonReturn;
        self.ivars().closing.set(close);
        close
    }

    fn open_window(&self) {
        let mtm = self.mtm();
        let app = NSApplication::sharedApplication(mtm);
        let menu = NSMenu::new(mtm);
        let item = NSMenuItem::new(mtm);
        let commands = NSMenu::new(mtm);
        // SAFETY: the report selector is defined above with an NSMenuItem
        // argument. NSApplication handles terminate: through the responder chain.
        unsafe {
            let dials = commands.addItemWithTitle_action_keyEquivalent(
                ns_string!("Show or Hide Native Studio"),
                Some(sel!(acidShowDials:)),
                ns_string!("k"),
            );
            dials.setTarget(Some(self));
            let copy = commands.addItemWithTitle_action_keyEquivalent(
                ns_string!("Copy Timing Report"),
                Some(sel!(acidCopyTimingReport:)),
                ns_string!("t"),
            );
            copy.setTarget(Some(self));
            commands.addItemWithTitle_action_keyEquivalent(
                ns_string!("Quit ACID PAL"),
                Some(sel!(terminate:)),
                ns_string!("q"),
            )
        };
        item.setSubmenu(Some(&commands));
        menu.addItem(&item);
        app.setMainMenu(Some(&menu));
        let frame = NSRect::new(NSPoint::new(0., 0.), NSSize::new(1080., 790.));
        // SAFETY: all Cocoa objects are created on the main thread. The window
        // is retained for the app lifetime and is not autoreleased on close.
        unsafe {
            let window = NSWindow::initWithContentRect_styleMask_backing_defer(
                NSWindow::alloc(mtm),
                frame,
                NSWindowStyleMask::Titled
                    | NSWindowStyleMask::Closable
                    | NSWindowStyleMask::Resizable
                    | NSWindowStyleMask::Miniaturizable,
                NSBackingStoreType::Buffered,
                false,
            );
            window.setReleasedWhenClosed(false);
            window.setDelegate(Some(ProtocolObject::from_ref(self)));
            window.setTitle(ns_string!("ACID PAL"));
            window.setContentMinSize(NSSize::new(800., 560.));
            let config = WKWebViewConfiguration::new(mtm);
            config.setWebsiteDataStore(&WKWebsiteDataStore::nonPersistentDataStore(mtm));
            config
                .userContentController()
                .addScriptMessageHandlerWithReply_contentWorld_name(
                    ProtocolObject::from_ref(self),
                    &WKContentWorld::pageWorld(mtm),
                    ns_string!("acid"),
                );
            let view =
                WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), frame, &config);
            view.setNavigationDelegate(Some(ProtocolObject::from_ref(self)));
            window.setContentView(Some(&view));
            view.loadHTMLString_baseURL(&self.ivars().html, None);
            let _ = self.ivars().web.set(view);
            window.center();
            window.makeKeyAndOrderFront(None);
            let _ = self.ivars().window.set(window);
        }
        #[allow(deprecated)]
        app.activateIgnoringOtherApps(true);
    }
}

fn resources() -> Result<PathBuf, Box<dyn std::error::Error>> {
    let executable = std::env::current_exe()?;
    Ok(executable
        .parent()
        .ok_or("Missing application bundle")?
        .join("../Resources"))
}

pub(super) fn check_dials() -> Result<(), Box<dyn std::error::Error>> {
    dials::check(&resources()?)
}

pub(super) fn launch() -> Result<(), Box<dyn std::error::Error>> {
    let mtm = MainThreadMarker::new().ok_or("Launch ACID PAL on the main thread.")?;
    let path = resources()?;
    let html = std::fs::read_to_string(path.join("Studio.html"))?;
    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Regular);
    let this = Delegate::alloc(mtm).set_ivars(State {
        window: OnceCell::new(),
        web: OnceCell::new(),
        notifying: Cell::new(false),
        pending: Cell::new(None),
        pending_studio: Cell::new(None),
        dials: OnceCell::new(),
        resources: path,
        closing: Cell::new(false),
        session: RefCell::new(Session::new()?),
        html: NSString::from_str(&html),
    });
    // SAFETY: NSObject's init takes the allocated instance and no arguments.
    let delegate: Retained<Delegate> = unsafe { msg_send![super(this), init] };
    app.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    app.run();
    Ok(())
}
