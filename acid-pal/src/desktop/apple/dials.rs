//! AppKit host for the Effect Knobs performance panel. The AppKit thread owns
//! JavaScriptCore, the view and the session. The audio callback sees none of them.
mod draw;
mod keys;
use super::Delegate;
use crate::session::Dials;
use keys::{Deck, KeyView};
use objc2::{
    AnyThread, DefinedClass, MainThreadOnly, define_class, msg_send,
    rc::{Retained, Weak},
    runtime::{AnyClass, AnyObject},
};
use objc2_app_kit::{
    NSAccessibility, NSAccessibilitySliderRole, NSBackingStoreType, NSEvent,
    NSEventModifierFlags as Flags, NSFloatingWindowLevel, NSImage, NSPanel, NSView, NSWindow,
    NSWindowStyleMask,
};
use objc2_foundation::{
    NSArray, NSBundle, NSNumber, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString, ns_string,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    cell::{Cell, RefCell},
    path::Path,
    rc::Rc,
};

const STRIP: f64 = 150.;
const MARGIN: f64 = 25.;
const TOP: f64 = 254.;
const WIDTH: f64 = MARGIN * 2. + STRIP * 5.;
const HEIGHT: f64 = 616.;
const CENTER: NSPoint = NSPoint::new(STRIP / 2., 105.);
const KEY: NSRect = NSRect::new(NSPoint::new(27., 221.), NSSize::new(96., 33.));

#[derive(Deserialize)]
struct Edit {
    #[serde(deserialize_with = "Deserialize::deserialize")]
    value: Option<f64>,
}

#[derive(Deserialize)]
struct Face {
    value: f64,
    #[serde(rename = "valueText")]
    value_text: String,
    min: f64,
    max: f64,
    label: String,
    unit: String,
    legends: [String; 3],
    held: bool,
    angle: f64,
    marks: [f64; 21],
    digits: [String; 4],
    edit: Option<Edit>,
}

struct Component {
    _context: Retained<AnyObject>,
    function: Retained<AnyObject>,
}

impl Component {
    fn load(resources: &Path) -> Result<Self, &'static str> {
        let source = std::fs::read_to_string(resources.join("Dials.js"))
            .map_err(|_| "Missing Dials.js. Rebuild the studio bundle.")?;
        let framework = NSBundle::bundleWithPath(ns_string!(
            "/System/Library/Frameworks/JavaScriptCore.framework"
        ))
        .ok_or("JavaScriptCore is missing.")?;
        // SAFETY: this is Apple's fixed system framework. Both the JSContext
        // and the JSValue it creates stay on the main thread. Only our bundled
        // program is evaluated. Session data is always a function argument.
        unsafe {
            if !framework.load() {
                return Err("Cannot load JavaScriptCore.");
            }
            let class = AnyClass::get(c"JSContext").ok_or("Cannot create a JavaScript context.")?;
            let context: Retained<AnyObject> = msg_send![class, new];
            let code = NSString::from_str(&source);
            let function: Option<Retained<AnyObject>> =
                msg_send![&*context, evaluateScript: &*code];
            let failure: Option<Retained<AnyObject>> = msg_send![&*context, exception];
            if failure.is_some() {
                return Err("Effect Knobs failed to initialize.");
            }
            Ok(Self {
                _context: context,
                function: function.ok_or("Missing Effect Knobs module.")?,
            })
        }
    }

    fn render(&self, state: &Dials, index: usize, gesture: Value) -> Option<Face> {
        self.call(
            &json!({
                "epoch": state.controls.epoch, "index": index, "value": state.values[index],
                "held": state.controls.held[index].is_some(), "gesture": gesture
            })
            .to_string(),
        )
    }

    fn call<T: serde::de::DeserializeOwned>(&self, raw: &str) -> Option<T> {
        let input = NSString::from_str(raw);
        let args = NSArray::from_slice(&[&*input]);
        // SAFETY: JSValue.callWithArguments takes an NSArray of bridged
        // objects and returns another JSValue. Its toString returns NSString.
        let text: Retained<NSString> = unsafe {
            let result: Option<Retained<AnyObject>> =
                msg_send![&*self.function, callWithArguments: &*args];
            let result = result?;
            let text: Option<Retained<NSString>> = msg_send![&*result, toString];
            text?
        };
        serde_json::from_str(&text.to_string()).ok()
    }
}

/// Check the installed module through Apple's JSContext bridge without
/// opening a window or audio device. Use a fresh session for the test.
pub(super) fn check(resources: &Path) -> Result<(), Box<dyn std::error::Error>> {
    let component = Component::load(resources)?;
    let mut session = super::Session::new()?;
    for (index, label) in ["Cutoff", "Resonance", "Env Mod", "Decay", "Accent"]
        .iter()
        .enumerate()
    {
        let before = session.dials();
        let face = component
            .render(&before, index, Value::Null)
            .ok_or("Missing dial")?;
        if face.label != *label || face.held || face.edit.is_some() {
            return Err("Unexpected initial dial state".into());
        }
        let high = face.value != face.max;
        let jump = json!({"_tag": "Jumped", "position": u8::from(high)});
        let turn = component
            .render(&before, index, jump)
            .and_then(|f| f.edit)
            .ok_or("Missing native turn")?;
        session.edit(before.controls.epoch, index, turn.value)?;
        let held = component
            .render(&session.dials(), index, json!("hold"))
            .ok_or("Missing hold")?;
        let release = held.edit.ok_or("Missing native release")?;
        let expected = if high { face.max } else { face.min };
        if !held.held || held.value != expected || release.value.is_some() {
            return Err("Incorrect native hold or release".into());
        }
        session.edit(before.controls.epoch, index, release.value)?;
        if session.dials().values != before.values {
            return Err("Native release changed the score readout".into());
        }
        println!("{label} passed at {}", held.value_text);
    }
    let snapshot = session.dispatch(r#"{"kind":"poll"}"#, |_| Ok(None));
    let deck = component.studio(&snapshot).ok_or("Missing native panel")?;
    if deck.keys.iter().filter(|k| k.pad.is_some()).count() != 16
        || deck.keys.len() != 42
        || deck.command.is_some()
    {
        return Err("Unexpected native keyboard layout".into());
    }
    for (id, expected) in [
        ("play", json!({"kind":"play","mode":"live"})),
        ("record", json!({"kind":"play","mode":"record"})),
        ("stop", json!({"kind":"stop"})),
    ] {
        if component.key(id, false).and_then(|d| d.command) != Some(expected) {
            return Err("Unexpected native transport command".into());
        }
    }
    let edit = component
        .key("raise", false)
        .and_then(|d| d.command)
        .ok_or("Missing step command")?;
    let edited = session.dispatch(&edit.to_string(), |_| Ok(None));
    let after = component.studio(&edited).ok_or("Missing edited panel")?;
    if after.warning || after.sequence == deck.sequence {
        return Err("Native step edit did not update the sequence".into());
    }
    println!("Native transport, sequencer and recorder passed.");
    Ok(())
}

struct Backing {
    logo: Retained<NSImage>,
    deck: RefCell<Deck>,
}

define_class!(
    // SAFETY: NSView is subclassable. AppKit draws on the main thread.
    #[unsafe(super = NSView)]
    #[thread_kind = MainThreadOnly]
    #[ivars = Backing]
    struct Chassis;
    unsafe impl NSObjectProtocol for Chassis {}
    impl Chassis {
        #[unsafe(method(isFlipped))]
        fn flipped(&self) -> bool { true }
        #[unsafe(method(drawRect:))]
        fn draw(&self, _: NSRect) {
            draw::chassis(&self.ivars().logo, &self.ivars().deck.borrow());
        }
    }
);

struct State {
    delegate: Weak<Delegate>,
    component: Rc<Component>,
    index: usize,
    face: RefCell<Face>,
    focused: Cell<bool>,
    dragging: Cell<bool>,
    epoch: Cell<u64>,
}

define_class!(
    // SAFETY: NSView is subclassable and all callbacks run on the main thread.
    #[unsafe(super = NSView)]
    #[thread_kind = MainThreadOnly]
    #[ivars = State]
    struct Dial;
    unsafe impl NSObjectProtocol for Dial {}

    impl Dial {
        #[unsafe(method(isFlipped))]
        fn flipped(&self) -> bool { true }

        #[unsafe(method(acceptsFirstResponder))]
        fn accepts_focus(&self) -> bool { true }

        #[unsafe(method(acceptsFirstMouse:))]
        fn first_click(&self, _: Option<&NSEvent>) -> bool { true }

        #[unsafe(method(becomeFirstResponder))]
        fn focus(&self) -> bool {
            self.ivars().focused.set(true);
            self.setNeedsDisplay(true);
            true
        }

        #[unsafe(method(resignFirstResponder))]
        fn blur(&self) -> bool {
            self.release_drag();
            self.ivars().focused.set(false);
            self.setNeedsDisplay(true);
            true
        }

        #[unsafe(method(drawRect:))]
        fn draw(&self, _: NSRect) {
            draw::dial(&self.ivars().face.borrow(), self.ivars().focused.get());
        }

        #[unsafe(method(mouseDown:))]
        fn pressed(&self, event: &NSEvent) {
            if let Some(window) = self.window() {
                window.makeFirstResponder(Some(self));
            }
            let p = self.convertPoint_fromView(event.locationInWindow(), None);
            if p.x >= KEY.origin.x && p.x <= KEY.origin.x + KEY.size.width
                && p.y >= KEY.origin.y && p.y <= KEY.origin.y + KEY.size.height {
                self.input(json!("hold"));
            } else if (p.x - CENTER.x).hypot(p.y - CENTER.y) <= 65. {
                if event.clickCount() == 2 {
                    self.input(json!({"_tag":"Reset"}));
                } else {
                    self.ivars().dragging.set(self.input(json!({"_tag":"Pressed","at":-p.y})));
                }
            }
        }

        #[unsafe(method(mouseDragged:))]
        fn moved(&self, event: &NSEvent) {
            if self.ivars().dragging.get() {
                let p = self.convertPoint_fromView(event.locationInWindow(), None);
                self.input(json!({"_tag":"Moved","at":-p.y,"fine":event.modifierFlags().contains(Flags::Shift)}));
            }
        }

        #[unsafe(method(mouseUp:))]
        fn released(&self, _: &NSEvent) { self.release_drag(); }

        #[unsafe(method(scrollWheel:))]
        fn wheel(&self, event: &NSEvent) {
            if !self.ivars().focused.get() || !self.window().is_some_and(|w| w.isKeyWindow()) {
                return;
            }
            if event.modifierFlags().intersects(Flags::Control | Flags::Command) { return; }
            let step = if event.hasPreciseScrollingDeltas() { 0.0002 } else { 0.02 };
            let fine = event.modifierFlags().contains(Flags::Shift);
            let mut delta = event.scrollingDeltaY();
            if fine && delta == 0. { delta = event.scrollingDeltaX(); }
            if delta != 0. { self.nudge(step * delta, fine); }
        }

        #[unsafe(method(keyDown:))]
        fn key(&self, event: &NSEvent) {
            let fine = event.modifierFlags().contains(Flags::Shift);
            match event.keyCode() {
                48 => {
                    if let Some(owner) = self.ivars().delegate.load()
                        && let Some(window) = owner.ivars().dials.get() {
                        window.advance(self.ivars().index, fine);
                    }
                }
                53 | 15 | 17 | 35 => {
                    self.release_drag();
                    keys::shortcut(&self.ivars().delegate, event);
                }
                123 | 125 => { self.nudge(-0.02, fine); }
                124 | 126 => { self.nudge(0.02, fine); }
                116 => { self.nudge(0.1, fine); }
                121 => { self.nudge(-0.1, fine); }
                115 | 119 => {
                    let position = u8::from(event.keyCode() == 119);
                    self.input(json!({"_tag":"Jumped","position":position}));
                }
                36 | 49 => { if !event.isARepeat() { self.input(json!("hold")); } }
                // SAFETY: Forward unhandled keys to NSView's NSResponder implementation.
                _ => unsafe { let _: () = msg_send![super(self), keyDown: event]; }
            }
        }

        #[unsafe(method(accessibilityPerformIncrement))]
        fn increment(&self) -> bool { self.nudge(0.02, false) }
        #[unsafe(method(accessibilityPerformDecrement))]
        fn decrement(&self) -> bool { self.nudge(-0.02, false) }
        #[unsafe(method(accessibilityPerformPress))]
        fn hold(&self) -> bool { self.input(json!("hold")) }
    }
);

impl Dial {
    fn nudge(&self, travel: f64, fine: bool) -> bool {
        self.input(json!({"_tag":"Nudged", "travel": if fine {travel / 10.} else {travel}}))
    }

    fn release_drag(&self) {
        if self.ivars().dragging.replace(false) {
            self.input(json!({"_tag":"Released"}));
        }
    }

    fn input(&self, gesture: Value) -> bool {
        let Some(owner) = self.ivars().delegate.load() else {
            return false;
        };
        let Ok(mut session) = owner.ivars().session.try_borrow_mut() else {
            return false;
        };
        let index = self.ivars().index;
        let state = session.dials();
        let Some(result) = self.ivars().component.render(&state, index, gesture) else {
            return false;
        };
        let Some(edit) = result.edit else { return true };
        if session
            .edit(state.controls.epoch, index, edit.value)
            .is_err()
        {
            return false;
        }
        let next = session.dials();
        drop(session);
        self.sync(&next);
        owner.notify_controls(next.controls);
        true
    }

    fn sync(&self, state: &Dials) {
        let ivars = self.ivars();
        if ivars.epoch.replace(state.controls.epoch) != state.controls.epoch {
            ivars.dragging.set(false);
        } else {
            let last = ivars.face.borrow();
            if last.value == state.values[ivars.index]
                && last.held == state.controls.held[ivars.index].is_some()
            {
                return;
            }
        }
        if let Some(face) = ivars.component.render(state, ivars.index, Value::Null) {
            ivars.face.replace(face);
            self.refresh();
        }
    }

    fn refresh(&self) {
        let face = self.ivars().face.borrow();
        let mode = if face.held { "held" } else { "automatic" };
        let label = NSString::from_str(&format!("{}, {mode}", face.value_text));
        // SAFETY: AXSlider expects a numeric value.
        unsafe { self.setAccessibilityValue(Some(&NSNumber::numberWithDouble(face.value))) }
        self.setAccessibilityValueDescription(Some(&label));
        self.setNeedsDisplay(true);
    }
}

pub(super) struct Window {
    panel: Retained<NSPanel>,
    dials: Vec<Retained<Dial>>,
    chassis: Retained<Chassis>,
    keys: Vec<Retained<KeyView>>,
    component: Rc<Component>,
}

impl Window {
    pub(super) fn new(
        owner: &Delegate,
        state: Dials,
        snapshot: &str,
    ) -> Result<Self, &'static str> {
        let mtm = owner.mtm();
        let resources = &owner.ivars().resources;
        let component = Rc::new(Component::load(resources)?);
        let path = resources.join("acid-pal.webp");
        let logo = NSImage::initWithContentsOfFile(
            NSImage::alloc(),
            &NSString::from_str(&path.to_string_lossy()),
        )
        .ok_or("Cannot load the ACID PAL badge.")?;
        let frame = NSRect::new(NSPoint::new(0., 0.), NSSize::new(WIDTH, HEIGHT));
        let panel = NSPanel::initWithContentRect_styleMask_backing_defer(
            NSPanel::alloc(mtm),
            frame,
            NSWindowStyleMask::Titled | NSWindowStyleMask::Closable,
            NSBackingStoreType::Buffered,
            false,
        );
        let deck = component
            .studio(snapshot)
            .ok_or("Cannot load studio controls.")?;
        let keys = deck
            .keys
            .iter()
            .enumerate()
            .map(|(index, key)| KeyView::make(owner, index, key))
            .collect::<Vec<_>>();
        let allocated = Chassis::alloc(mtm).set_ivars(Backing {
            logo,
            deck: RefCell::new(deck),
        });
        // SAFETY: this NSView subclass has its ivars initialized, and the
        // delegate retains the panel across close/reopen.
        let chassis: Retained<Chassis> = unsafe {
            panel.setReleasedWhenClosed(false);
            panel.setLevel(NSFloatingWindowLevel);
            msg_send![super(allocated), initWithFrame: frame]
        };
        chassis.setWantsLayer(true);
        panel.setContentView(Some(&chassis));
        panel.setTitle(ns_string!("ACID PAL — Performance Panel · ⌘K Hide"));
        for key in &keys {
            chassis.addSubview(key);
        }
        let mut dials = Vec::with_capacity(state.values.len());
        for index in 0..state.values.len() {
            let face = component
                .render(&state, index, Value::Null)
                .ok_or("Cannot read the Effect Knobs view.")?;
            let (min, max) = (face.min, face.max);
            let label = NSString::from_str(&face.label);
            let frame = NSRect::new(
                NSPoint::new(MARGIN + index as f64 * STRIP, TOP),
                NSSize::new(STRIP, 262.),
            );
            let allocated = Dial::alloc(mtm).set_ivars(State {
                delegate: Weak::new(owner),
                component: component.clone(),
                index,
                face: RefCell::new(face),
                focused: Cell::new(false),
                dragging: Cell::new(false),
                epoch: Cell::new(state.controls.epoch),
            });
            // SAFETY: designated NSView initializer. AXSlider's range and
            // value are NSNumbers in the same units as the control model.
            let dial: Retained<Dial> = unsafe {
                let view: Retained<Dial> = msg_send![super(allocated), initWithFrame: frame];
                view.setAccessibilityElement(true);
                view.setAccessibilityRole(Some(NSAccessibilitySliderRole));
                view.setAccessibilityMinValue(Some(&NSNumber::numberWithDouble(min)));
                view.setAccessibilityMaxValue(Some(&NSNumber::numberWithDouble(max)));
                view
            };
            dial.setAccessibilityLabel(Some(&label));
            dial.setAccessibilityHelp(Some(ns_string!(
                "Drag vertically or focus to use the wheel. Shift for fine control. Space toggles hold. Escape stops Performance."
            )));
            dial.refresh();
            chassis.addSubview(&dial);
            dials.push(dial);
        }
        panel.setInitialFirstResponder(Some(&dials[0]));
        panel.setFloatingPanel(true);
        panel.setBecomesKeyOnlyIfNeeded(false);
        panel.setHidesOnDeactivate(true);
        if let Some(main) = owner.ivars().window.get()
            && let Some(screen) = main.screen()
        {
            let area = screen.visibleFrame();
            let w = main.frame();
            let size = panel.frame().size;
            let right = w.origin.x + w.size.width + 10.;
            let edge = area.origin.x + area.size.width - size.width;
            let left = w.origin.x - size.width - 10.;
            let x = if right <= edge {
                right
            } else if left >= area.origin.x {
                left
            } else {
                // Center over the main window on a smaller screen.
                (w.origin.x + (w.size.width - size.width) / 2.).min(edge)
            };
            let y = if right <= edge || left >= area.origin.x {
                w.origin.y + w.size.height - size.height
            } else if w.origin.y - size.height - 10. >= area.origin.y {
                w.origin.y - size.height - 10.
            } else {
                w.origin.y + (w.size.height - size.height) / 2.
            };
            let top = area.origin.y + area.size.height - size.height;
            panel.setFrameOrigin(NSPoint::new(
                x.max(area.origin.x),
                y.min(top).max(area.origin.y),
            ));
        } else {
            panel.center();
        }
        Ok(Self {
            panel,
            dials,
            chassis,
            keys,
            component,
        })
    }

    fn advance(&self, current: usize, backwards: bool) {
        let count = self.dials.len();
        let len = count + self.keys.len();
        for offset in 1..=len {
            let next = (current + if backwards { len - offset } else { offset }) % len;
            if next < count {
                self.panel.makeFirstResponder(Some(&self.dials[next]));
                return;
            }
            if self.keys[next - count].enabled() {
                self.panel
                    .makeFirstResponder(Some(&self.keys[next - count]));
                return;
            }
        }
    }

    pub(super) fn toggle(&self, main: &NSWindow, state: Dials, snapshot: &str) {
        if self.panel.isVisible() {
            self.hide();
            main.makeKeyAndOrderFront(None);
        } else {
            for dial in &self.dials {
                dial.release_drag();
                dial.sync(&state);
            }
            self.refresh_deck(snapshot);
            self.panel.makeKeyAndOrderFront(None);
        }
    }

    pub(super) fn sync(&self, state: Dials, snapshot: &str) {
        if self.panel.isVisible() {
            self.refresh_deck(snapshot);
            for dial in &self.dials {
                dial.sync(&state);
            }
        }
    }

    pub(super) fn hide(&self) {
        for dial in &self.dials {
            dial.release_drag();
        }
        self.panel.orderOut(None);
    }
}
