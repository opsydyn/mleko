//! AppKit drawing primitives. All dimensions are in flipped view points.
use super::{CENTER, Face, HEIGHT, KEY, MARGIN, STRIP, TOP, WIDTH};
use objc2::{AnyThread, rc::Retained, runtime::AnyObject};
use objc2_app_kit::{
    NSBezierPath, NSColor, NSCompositingOperation, NSFont, NSGradient, NSImage, NSLineCapStyle,
    NSStringDrawing,
};
use objc2_foundation::{NSDictionary, NSPoint, NSRect, NSSize, NSString, ns_string};
#[path = "plate.rs"]
mod plate;
use super::keys::{Deck, Key};
pub(super) use plate::{chassis, dial, key};

fn color(rgb: u32) -> Retained<NSColor> {
    let channel = |n| f64::from((rgb >> n) & 255u32) / 255.;
    NSColor::colorWithSRGBRed_green_blue_alpha(channel(16), channel(8), channel(0), 1.)
}

fn rect((x, y, w, h): (f64, f64, f64, f64)) -> NSRect {
    NSRect::new(NSPoint::new(x, y), NSSize::new(w, h))
}

fn plate(bounds: (f64, f64, f64, f64), radius: f64, top: u32, bottom: u32) {
    let path =
        NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(rect(bounds), radius, radius);
    if top != bottom
        && let Some(gradient) = NSGradient::initWithStartingColor_endingColor(
            NSGradient::alloc(),
            &color(top),
            &color(bottom),
        )
    {
        gradient.drawInBezierPath_angle(&path, 90.);
    } else {
        color(top).setFill();
        path.fill();
    }
}

fn line(a: (f64, f64), b: (f64, f64), width: f64, ink: u32) {
    let path = NSBezierPath::bezierPath();
    path.moveToPoint(NSPoint::new(a.0, a.1));
    path.lineToPoint(NSPoint::new(b.0, b.1));
    path.setLineWidth(width);
    color(ink).setStroke();
    path.stroke();
}

fn arc(radius: f64, end: f64, width: f64, ink: u32) {
    if end <= -135. {
        return;
    }
    let path = NSBezierPath::bezierPath();
    path.appendBezierPathWithArcWithCenter_radius_startAngle_endAngle_clockwise(
        CENTER,
        radius,
        -225.,
        end - 90.,
        false,
    );
    path.setLineWidth(width);
    path.setLineCapStyle(NSLineCapStyle::Round);
    color(ink).setStroke();
    path.stroke();
}

fn label(value: &str, x: f64, y: f64, size: f64, ink: u32) {
    let text = NSString::from_str(value);
    let font = NSFont::boldSystemFontOfSize(size);
    let foreground = color(ink);
    // SAFETY: NSStringDrawing expects NSFont and NSColor under these AppKit keys.
    unsafe {
        let attrs = NSDictionary::<NSString, AnyObject>::from_slices(
            // The raw AppKit attributed string keys avoid linking UIFoundation.
            &[ns_string!("NSFont"), ns_string!("NSColor")],
            &[&*font, &*foreground],
        );
        let metrics = text.sizeWithAttributes(Some(&attrs));
        let origin = NSPoint::new(
            (x - metrics.width / 2.).round(),
            (y - metrics.height / 2.).round(),
        );
        text.drawAtPoint_withAttributes(origin, Some(&attrs));
    }
}

fn badge(image: &NSImage, bounds: (f64, f64, f64, f64)) {
    // SAFETY: no drawing hints, draw the whole bundled logo in flipped coordinates.
    unsafe {
        image.drawInRect_fromRect_operation_fraction_respectFlipped_hints(
            rect(bounds),
            NSRect::default(),
            NSCompositingOperation::SourceOver,
            1.,
            true,
            None,
        );
    }
}
