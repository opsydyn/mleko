//! AppKit studio with a local WebKit panel and a native performance panel.
#![deny(unsafe_op_in_unsafe_fn)]
#[cfg(feature = "arrangement")]
mod chain;
#[cfg(feature = "arrangement")]
mod chain_files;
#[cfg(feature = "arrangement")]
mod chain_transfer;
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
    #[cfg(feature = "arrangement")]
    chain: OnceCell<chain::Window>,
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

        #[cfg(feature = "arrangement")]
        #[unsafe(method(acidShowChain:))]
        fn show_chain(&self, _: &NSMenuItem) {
            let chain = &self.ivars().chain;
            if chain.get().is_none() {
                match chain::Window::new(self) {
                    Ok(window) => { let _ = chain.set(window); }
                    Err(message) => {
                        let alert = NSAlert::new(self.mtm());
                        alert.setMessageText(ns_string!("Chain Studio unavailable"));
                        alert.setInformativeText(&NSString::from_str(message));
                        alert.runModal();
                        return;
                    }
                }
            }
            if let Some(chain) = chain.get() {
                chain.show(self);
            }
        }

        #[unsafe(method(acidCopyTimingReport:))]
        fn copy_timing(&self, _: &NSMenuItem) {
            #[cfg(feature = "arrangement")]
            if let Some(chain) = self.ivars().chain.get()
                && chain.frame.isKeyWindow() {
                chain.copy_timing();
                return;
            }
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
        fn should_close(&self, _window: &NSWindow) -> bool {
            self.window_close(_window)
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
            #[cfg(feature = "arrangement")]
            if let Some(chain) = self.ivars().chain.get() {
                chain.close();
            }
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
            let response = self.script_message(message);
            let (text, error) = match response {
                Ok(text) => (text, false),
                Err(text) => (text, true),
            };
            let value = NSString::from_str(&text);
            let ptr = Retained::as_ptr(&value).cast_mut();
            if error {
                reply.call((null_mut(), ptr));
            } else {
                reply.call((ptr.cast(), null_mut()));
            }
        }
    }

    unsafe impl WKNavigationDelegate for Delegate {
        #[unsafe(method(webView:decidePolicyForNavigationAction:decisionHandler:))]
        unsafe fn policy(
            &self,
            view: &WKWebView,
            action: &WKNavigationAction,
            reply: &DynBlock<dyn Fn(WKNavigationActionPolicy)>,
        ) {
            // SAFETY: the incoming action is valid throughout the delegate call.
            let local = self.ivars().web.get().is_some_and(|main| &**main == view) && unsafe { action.request() }
                .URL()
                .and_then(|url| url.absoluteString())
                .is_some_and(|url| url.to_string() == "about:blank");
            #[cfg(feature = "arrangement")]
            let local = local || self.ivars().chain.get().is_some_and(|chain| chain.allows(view, action));
            reply.call((if local {
                WKNavigationActionPolicy::Allow
            } else {
                WKNavigationActionPolicy::Cancel
            },));
        }

        #[unsafe(method(webViewWebContentProcessDidTerminate:))]
        unsafe fn crashed(&self, view: &WKWebView) {
            #[cfg(feature = "arrangement")]
            if let Some(chain) = self.ivars().chain.get() && chain.owns(view) {
                chain.crashed(view);
                return;
            }
            if !self.ivars().web.get().is_some_and(|main| &**main == view) {
                return;
            }
            if let Ok(mut session) = self.ivars().session.try_borrow_mut() {
                session.shutdown();
            }
            // SAFETY: use only the immutable bundled page. Never restart audio.
            unsafe { view.loadHTMLString_baseURL(&self.ivars().html, None) };
        }
    }
);

impl Delegate {
    fn script_message(&self, message: &WKScriptMessage) -> Result<String, String> {
        // SAFETY: the WebKit delegate supplied a live message on the main thread.
        let (main, web, name, body) = unsafe {
            (
                message.frameInfo().isMainFrame(),
                message.webView(),
                message.name(),
                message.body(),
            )
        };
        let web = web
            .filter(|_| main)
            .ok_or("Only the main studio frame is allowed.")?;
        let text = body
            .downcast_ref::<NSString>()
            .ok_or("Expected a JSON command.")?;
        #[cfg(feature = "arrangement")]
        if !name.isEqualToString(ns_string!("acid"))
            && let Some(chain) = self.ivars().chain.get()
        {
            return chain.dispatch(self, &web, &name, &text.to_string());
        }
        if !name.isEqualToString(ns_string!("acid")) || Some(&web) != self.ivars().web.get() {
            return Err("Unknown studio page.".into());
        }
        let mut session = self
            .ivars()
            .session
            .try_borrow_mut()
            .map_err(|_| "Studio unavailable.")?;
        let result = self.dispatch_session(&mut session, &text.to_string());
        let state = session.dials();
        drop(session);
        if let Some(dials) = self.ivars().dials.get() {
            dials.sync(state, &result);
        }
        Ok(result)
    }

    fn window_close(&self, _window: &NSWindow) -> bool {
        #[cfg(feature = "arrangement")]
        if let Some(chain) = self.ivars().chain.get()
            && _window == &*chain.frame
        {
            if !self.confirm_chain() {
                return false;
            }
            chain.close();
            return true;
        }
        let confirmed = self.confirm_close();
        #[cfg(feature = "arrangement")]
        if confirmed && let Some(chain) = self.ivars().chain.get() {
            chain.close();
        }
        if confirmed && let Some(dials) = self.ivars().dials.get() {
            dials.hide();
        }
        confirmed
    }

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
            // The panel can be key while its invoking document stays main.
            // Return focus to that document without changing the panel's session.
            #[cfg(feature = "arrangement")]
            let main = state
                .chain
                .get()
                .filter(|chain| chain.frame.isMainWindow() && chain.frame.isVisible())
                .map_or(main, |chain| &chain.frame);
            panel.toggle(main, current, &snapshot);
        }
        Ok(())
    }

    fn dispatch_session(&self, session: &mut Session, raw: &str) -> String {
        #[cfg(feature = "arrangement")]
        if self.ivars().chain.get().is_some_and(chain::Window::active)
            && raw.len() <= 1024
            && chain::is_command(raw, "play")
        {
            // Keep the serial, state and meter protocol intact in both performance panels.
            let poll = session.dispatch(r#"{"kind":"poll"}"#, |_| unreachable!());
            if let Ok(mut state) = serde_json::from_str::<serde_json::Value>(&poll) {
                state["error"] = "Stop Chain Studio before starting a performance.".into();
                return state.to_string();
            }
            return poll;
        }
        session.dispatch(raw, |op| pick(self.mtm(), op))
    }

    fn native_command(&self, raw: &str) -> Option<(super::session::Dials, String)> {
        let mut session = self.ivars().session.try_borrow_mut().ok()?;
        let result = self.dispatch_session(&mut session, raw);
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

    #[cfg(feature = "arrangement")]
    fn confirm_chain(&self) -> bool {
        if !self.ivars().chain.get().is_some_and(chain::Window::warn) {
            return true;
        }
        let alert = NSAlert::new(self.mtm());
        alert.setMessageText(ns_string!("Close Chain Studio?"));
        alert.setInformativeText(ns_string!("Closing stops the jam and cancels any file transfer. Cancel to save your changes first."));
        alert.addButtonWithTitle(ns_string!("Cancel"));
        alert.addButtonWithTitle(ns_string!("Close"));
        alert.runModal() == NSAlertSecondButtonReturn
    }

    fn confirm_close(&self) -> bool {
        if self.ivars().closing.get() {
            return true;
        }
        #[cfg(feature = "arrangement")]
        if !self.confirm_chain() {
            return false;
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
            #[cfg(feature = "arrangement")]
            {
                let chain = commands.addItemWithTitle_action_keyEquivalent(
                    ns_string!("Jam with Astra 6.3 — Open Chain Studio"),
                    Some(sel!(acidShowChain:)),
                    ns_string!("j"),
                );
                chain.setTarget(Some(self));
                commands.addItemWithTitle_action_keyEquivalent(
                    ns_string!("Close Window"),
                    Some(sel!(performClose:)),
                    ns_string!("w"),
                );
            }
            let dials = commands.addItemWithTitle_action_keyEquivalent(
                ns_string!("Show or Hide Performance Panel"),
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
        #[cfg(feature = "arrangement")]
        {
            let edit = NSMenu::initWithTitle(NSMenu::alloc(mtm), ns_string!("Edit"));
            for (title, action, key) in [
                (ns_string!("Cut"), sel!(cut:), ns_string!("x")),
                (ns_string!("Copy"), sel!(copy:), ns_string!("c")),
                (ns_string!("Paste"), sel!(paste:), ns_string!("v")),
                (ns_string!("Select All"), sel!(selectAll:), ns_string!("a")),
            ] {
                // SAFETY: standard responder-chain text editing commands.
                unsafe {
                    edit.addItemWithTitle_action_keyEquivalent(title, Some(action), key);
                }
            }
            let item = NSMenuItem::new(mtm);
            item.setTitle(ns_string!("Edit"));
            item.setSubmenu(Some(&edit));
            menu.addItem(&item);
        }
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
            #[cfg(feature = "arrangement")]
            window.setTitle(ns_string!(
                "ACID PAL — Performance · ⌘K Panel · ⌘J Jam with Astra"
            ));
            #[cfg(not(feature = "arrangement"))]
            window.setTitle(ns_string!("ACID PAL — Performance · ⌘K Panel"));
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
            let _ = self.ivars().web.set(view.clone());
            view.loadHTMLString_baseURL(&self.ivars().html, None);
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

fn delegate(mtm: MainThreadMarker) -> Result<Retained<Delegate>, Box<dyn std::error::Error>> {
    let path = resources()?;
    let html = std::fs::read_to_string(path.join("Studio.html"))?;
    let this = Delegate::alloc(mtm).set_ivars(State {
        window: OnceCell::new(),
        web: OnceCell::new(),
        notifying: Cell::new(false),
        pending: Cell::new(None),
        pending_studio: Cell::new(None),
        dials: OnceCell::new(),
        #[cfg(feature = "arrangement")]
        chain: OnceCell::new(),
        resources: path,
        closing: Cell::new(false),
        session: RefCell::new(Session::new()?),
        html: NSString::from_str(&html),
    });
    // SAFETY: NSObject's init takes the allocated instance and no arguments.
    Ok(unsafe { msg_send![super(this), init] })
}

#[cfg(feature = "arrangement")]
pub(super) fn check_chain() -> Result<(), Box<dyn std::error::Error>> {
    let mtm = MainThreadMarker::new().ok_or("Run the Chain Studio check on the main thread.")?;
    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Accessory);
    app.finishLaunching();
    let owner = delegate(mtm)?;
    let window = chain::Window::new(&owner)?;
    let chain = owner.ivars().chain.get_or_init(|| window);
    chain.frame.setIgnoresMouseEvents(true);
    chain.show(&owner);
    let result = chain.check();
    chain.close();
    result
}

pub(super) fn launch() -> Result<(), Box<dyn std::error::Error>> {
    let mtm = MainThreadMarker::new().ok_or("Launch ACID PAL on the main thread.")?;
    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Regular);
    let delegate = delegate(mtm)?;
    app.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    app.run();
    Ok(())
}
