//! Native keys send commands through the same Rust dispatcher as WebKit.
use super::{Component, Delegate, Flags, Window, draw};
use objc2::{
    DefinedClass, MainThreadOnly, define_class, msg_send,
    rc::{Retained, Weak},
};
use objc2_app_kit::{
    NSAccessibility, NSAccessibilityButtonRole, NSAlert, NSAlertSecondButtonReturn, NSEvent, NSView,
};
use objc2_foundation::{NSObjectProtocol, NSPoint, NSRect, NSSize, NSString, ns_string};
use serde::Deserialize;
use serde_json::{Value, json};
use std::cell::{Cell, RefCell};

#[derive(Deserialize, PartialEq)]
pub(super) struct Deck {
    pub keys: Vec<Key>,
    pub clock: [Vec<String>; 4],
    pub status: String,
    pub level: usize,
    pub title: String,
    pub sequence: String,
    pub take: String,
    pub info: String,
    pub message: String,
    pub health: String,
    pub warning: bool,
    pub timing: bool,
    pub command: Option<Value>,
    pub confirm: bool,
}

#[derive(Clone, PartialEq, Deserialize)]
pub(super) struct Key {
    pub id: String,
    pub text: String,
    pub label: String,
    pub rect: [f64; 4],
    pub on: bool,
    pub disabled: bool,
    pub pad: Option<Pad>,
}

#[derive(Clone, PartialEq, Deserialize)]
pub(super) struct Pad {
    pub number: String,
    pub playing: bool,
    pub selected: bool,
    pub accent: bool,
    pub slide: bool,
    pub gate: usize,
}

impl Component {
    pub(super) fn studio(&self, snapshot: &str) -> Option<Deck> {
        // The snapshot is serialized by Session. Pass it as data to render.
        self.call(&format!(r#"{{"studio":true,"reply":{snapshot}}}"#))
    }

    pub(super) fn key(&self, id: &str, confirmed: bool) -> Option<Deck> {
        self.call(&json!({"studio":true, "press":id, "confirmed":confirmed}).to_string())
    }
}

impl Window {
    pub(super) fn refresh_deck(&self, snapshot: &str) {
        if let Some(deck) = self.component.studio(snapshot) {
            self.display(deck);
        }
    }

    fn display(&self, deck: Deck) {
        let old = &self.chassis.ivars().deck;
        if *old.borrow() == deck {
            return;
        }
        for (view, key) in self.keys.iter().zip(&deck.keys) {
            view.update(key);
        }
        old.replace(deck);
        self.chassis.setNeedsDisplay(true);
    }

    fn press(&self, owner: &Delegate, id: &str) -> bool {
        let Some(mut deck) = self.component.key(id, false) else {
            return false;
        };
        if deck.confirm {
            let dialog = NSAlert::new(owner.mtm());
            dialog.setMessageText(ns_string!("Clear this take?"));
            dialog.setInformativeText(ns_string!("This removes the take from memory. Unsaved moves will be lost. Files on disk stay unchanged."));
            dialog.addButtonWithTitle(ns_string!("Cancel"));
            dialog.addButtonWithTitle(ns_string!("Clear Take"));
            if dialog.runModal() != NSAlertSecondButtonReturn {
                return false;
            }
            let Some(confirmed) = self.component.key(id, true) else {
                return false;
            };
            deck = confirmed;
        }
        if let Some(command) = deck.command {
            owner.native_command(&command.to_string()).is_some()
        } else {
            self.display(deck);
            true
        }
    }
}

pub(super) fn shortcut(delegate: &Weak<Delegate>, event: &NSEvent) {
    if event.isARepeat()
        || event
            .modifierFlags()
            .intersects(Flags::Control | Flags::Command | Flags::Option)
    {
        return;
    }
    if let Some(owner) = delegate.load() {
        if event.keyCode() == 53 {
            owner.native_command(r#"{"kind":"stop"}"#);
        } else if let Some(window) = owner.ivars().dials.get() {
            let key = match event.keyCode() {
                35 => "play",
                15 => "record",
                17 => "replay",
                _ => return,
            };
            window.press(&owner, key);
        }
    }
}

pub(super) struct KeyState {
    delegate: Weak<Delegate>,
    index: usize,
    key: RefCell<Key>,
    focused: Cell<bool>,
}

define_class!(
    // SAFETY: AppKit calls this NSView subclass on the main thread.
    #[unsafe(super = NSView)]
    #[thread_kind = MainThreadOnly]
    #[ivars = KeyState]
    pub(super) struct KeyView;
    unsafe impl NSObjectProtocol for KeyView {}
    impl KeyView {
        #[unsafe(method(isFlipped))]
        fn flipped(&self) -> bool { true }
        #[unsafe(method(acceptsFirstMouse:))]
        fn first_click(&self, _: Option<&NSEvent>) -> bool { true }
        #[unsafe(method(acceptsFirstResponder))]
        fn accepts_focus(&self) -> bool { self.enabled() }
        #[unsafe(method(becomeFirstResponder))]
        fn focus(&self) -> bool { self.ivars().focused.set(true); self.setNeedsDisplay(true); true }
        #[unsafe(method(resignFirstResponder))]
        fn blur(&self) -> bool { self.ivars().focused.set(false); self.setNeedsDisplay(true); true }
        #[unsafe(method(drawRect:))]
        fn draw(&self, _: NSRect) {
            draw::key(&self.ivars().key.borrow(), self.ivars().focused.get());
        }
        #[unsafe(method(mouseDown:))]
        fn pressed(&self, event: &NSEvent) {
            if !self.enabled() { return }
            if event.clickCount() > 1 && !matches!(self.ivars().key.borrow().id.as_str(),
                "previous" | "next" | "raise" | "lower" | "shorter" | "longer") { return }
            if let Some(window) = self.window() { window.makeFirstResponder(Some(self)); }
            self.activate();
        }
        #[unsafe(method(accessibilityPerformPress))]
        fn accessible_press(&self) -> bool { self.activate() }

        #[unsafe(method(keyDown:))]
        fn key_down(&self, event: &NSEvent) {
            match event.keyCode() {
                53 | 15 | 17 | 35 => shortcut(&self.ivars().delegate, event),
                36 | 49 => { if !event.isARepeat() { self.activate(); } }
                48 | 123 | 124 => {
                    if let Some(owner) = self.ivars().delegate.load()
                        && let Some(panel) = owner.ivars().dials.get() {
                        let backwards = event.keyCode() == 123 ||
                            (event.keyCode() == 48 && event.modifierFlags().contains(Flags::Shift));
                        panel.advance(panel.dials.len() + self.ivars().index, backwards);
                    }
                }
                // SAFETY: pass unhandled keys to NSView.
                _ => unsafe { let _: () = msg_send![super(self), keyDown: event]; }
            }
        }
    }
);

impl KeyView {
    pub(super) fn make(owner: &Delegate, index: usize, key: &Key) -> Retained<Self> {
        let [x, y, w, h] = key.rect;
        let frame = NSRect::new(NSPoint::new(x, y), NSSize::new(w, h));
        let view = Self::alloc(owner.mtm()).set_ivars(KeyState {
            delegate: Weak::new(owner),
            index,
            key: RefCell::new(key.clone()),
            focused: Cell::new(false),
        });
        // SAFETY: designated NSView initializer and system AXButton role.
        let view: Retained<Self> = unsafe {
            let view: Retained<Self> = msg_send![super(view), initWithFrame: frame];
            view.setAccessibilityElement(true);
            view.setAccessibilityRole(Some(NSAccessibilityButtonRole));
            view
        };
        view.describe(key);
        view
    }

    fn describe(&self, key: &Key) {
        let mut label = key.label.clone();
        if key.pad.as_ref().is_some_and(|p| p.selected) || key.on && key.pad.is_none() {
            label.push_str(", selected");
        }
        self.setAccessibilityLabel(Some(&NSString::from_str(&label)));
        self.setAccessibilityEnabled(!key.disabled);
    }

    fn update(&self, key: &Key) {
        if *self.ivars().key.borrow() != *key {
            self.ivars().key.replace(key.clone());
            self.describe(key);
            self.setNeedsDisplay(true);
        }
    }

    pub(super) fn enabled(&self) -> bool {
        !self.ivars().key.borrow().disabled
    }

    fn activate(&self) -> bool {
        if !self.enabled() {
            return false;
        }
        let id = self.ivars().key.borrow().id.clone();
        let Some(owner) = self.ivars().delegate.load() else {
            return false;
        };
        owner
            .ivars()
            .dials
            .get()
            .is_some_and(|panel| panel.press(&owner, &id))
    }
}
