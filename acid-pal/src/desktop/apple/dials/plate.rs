//! AppKit chassis and control strips. All numeric labels, angles and LCD
//! masks are supplied by the same Effect Knobs scale as the web player.
use super::{
    CENTER, Deck, Face, HEIGHT, KEY, Key, MARGIN, NSImage, STRIP, TOP, WIDTH, arc, badge, label,
    line, plate,
};

const GREEN: u32 = 0xc1f959;
const AMBER: u32 = 0xffac52;
const INK: u32 = 0xe1e3de;
const MUTED: u32 = 0xb7bdb8;

pub(crate) fn chassis(image: &NSImage, deck: &Deck) {
    plate((0., 0., WIDTH, HEIGHT), 0., 0x414349, 0x25272b);
    for x in [0., WIDTH - 11.] {
        plate((x, 0., 11., HEIGHT), 0., 0x29292c, 0x101114);
        line((x + 4., 0.), (x + 4., HEIGHT), 1., 0x515356);
    }
    for y in [18., HEIGHT - 18.] {
        for x in [MARGIN, WIDTH - MARGIN] {
            plate((x - 5., y - 4., 10., 10.), 5., 0x101114, 0x101114);
            plate((x - 4.5, y - 4.5, 9., 9.), 4.5, 0xe0e1dd, 0x5d6062);
            line((x - 2., y + 1.5), (x + 2., y - 1.5), 1.6, 0x25262b);
        }
    }
    badge(image, (46., 10., 162., 54.));
    display(deck);
    for y in [73., TOP - 6., TOP + 262., HEIGHT - 41.] {
        line((MARGIN, y), (WIDTH - MARGIN, y), 1., 0x16171a);
        line((MARGIN, y + 1.), (WIDTH - MARGIN, y + 1.), 1., 0x55565a);
    }
    for i in 1..5 {
        let x = MARGIN + STRIP * f64::from(i);
        line((x, TOP + 6.), (x, TOP + 254.), 1., 0x242529);
        line((x + 1., TOP + 6.), (x + 1., TOP + 254.), 1., 0x47494e);
    }
}

fn radial(angle: f64, r: f64) -> (f64, f64) {
    let (s, c) = angle.to_radians().sin_cos();
    (CENTER.x + s * r, CENTER.y - c * r)
}

fn disc(r: f64, offset: f64, top: u32, bottom: u32) {
    plate(
        (CENTER.x - r, CENTER.y - r + offset, 2. * r, 2. * r),
        r,
        top,
        bottom,
    );
}

pub(crate) fn dial(face: &Face, focused: bool) {
    let mid = CENTER.x;
    let focus = if focused { GREEN } else { INK };
    if focused {
        line((mid - 54., 13.), (mid - 46., 13.), 2., GREEN);
        line((mid + 46., 13.), (mid + 54., 13.), 2., GREEN);
    }
    label(&face.label.to_uppercase(), mid, 13., 12., focus);
    label(&face.legends[0], mid - 46., 160., 10., MUTED);
    label(&face.legends[1], mid, 31., 10., MUTED);
    label(&face.legends[2], mid + 46., 160., 10., MUTED);
    disc(54., 1., 0x232429, 0x57585b);
    disc(53., 0., 0x101114, 0x25272b);
    arc(48., 135., 4., 0x383c3a);
    arc(48., face.angle, 5., 0x586f36);
    arc(48., face.angle, 3., GREEN);
    for (i, &a) in face.marks.iter().enumerate() {
        let major = i % 5 == 0;
        line(
            radial(a, 57.),
            radial(a, if major { 65. } else { 62. }),
            if major { 1.8 } else { 1.1 },
            if major { INK } else { MUTED },
        );
    }
    disc(42., 5., 0x101113, 0x090a0b);
    disc(42., 0., 0x74777a, 0x0a0b0c);
    disc(41., 0., 0x393a3f, 0x0c0c0f);
    for i in 0..60 {
        let a = f64::from(i) * 6. + face.angle;
        // The knurls rotate under a stationary overhead light.
        let ridge = match (a + 45.).rem_euclid(360.) {
            deg if deg <= 90. => 0x68696c,
            deg if (145.0..=305.0).contains(&deg) => 0x222326,
            _ => 0x414348,
        };
        line(radial(a, 33.), radial(a, 40.5), 2.3, 0x08090b);
        line(radial(a + 1.9, 33.), radial(a + 1.9, 40.), 1.15, ridge);
    }
    disc(34.5, 0., 0x97999b, 0x0a0a0c);
    disc(33.5, 0., 0x414248, 0x151519);
    disc(32., 0., 0x35363b, 0x141519);
    line(
        radial(face.angle, 10.),
        radial(face.angle, 33.),
        5.5,
        0x17181a,
    );
    line(
        radial(face.angle, 11.),
        radial(face.angle, 32.),
        3.2,
        0xf4f5ef,
    );

    readout(face);
    let (x, y) = (KEY.origin.x, KEY.origin.y);
    let (w, h) = (KEY.size.width, KEY.size.height);
    plate((x, y, w, h), 5., 0x030404, 0x0a0a0a);
    plate((x + 2., y + 2., w - 4., h - 4.), 4., 0x4a4b50, 0x121316);
    let (legend, lamp, ink) = if face.held {
        ("HOLD", AMBER, AMBER)
    } else {
        ("AUTO", 0x586444, INK)
    };
    line((mid - 16., y + 5.), (mid + 16., y + 5.), 2., lamp);
    label(legend, mid, y + 18., 11., ink);
}

fn readout(face: &Face) {
    plate((24., 175., 102., 36.), 5., 0x030405, 0x505158);
    plate((25., 176., 100., 33.), 4., 0x070b09, 0x101915);
    let percent = face.unit == "%";
    for (i, mask) in face.digits.iter().enumerate().skip(usize::from(percent)) {
        let x = 37. + 15. * i as f64 - if percent { 7.5 } else { 0. };
        digit(mask, x, 182.5, 1.);
    }
    label(
        &face.unit,
        if percent { 100. } else { 109. },
        198.,
        11.,
        GREEN,
    );
}

fn digit(mask: &str, x: f64, y: f64, scale: f64) {
    for (id, (x1, y1, x2, y2)) in [
        ('a', (1., 0., 9., 0.)),
        ('b', (10., 1., 10., 9.)),
        ('c', (10., 11., 10., 19.)),
        ('d', (1., 20., 9., 20.)),
        ('e', (0., 11., 0., 19.)),
        ('f', (0., 1., 0., 9.)),
        ('g', (1., 10., 9., 10.)),
    ] {
        let p = |a: f64, b: f64| (x + scale * (a + (20. - b) * 0.075), y + scale * b);
        line(
            p(x1, y1),
            p(x2, y2),
            2.1 * scale,
            if mask.contains(id) { GREEN } else { 0x20301b },
        );
    }
}

fn short(text: &str, limit: usize) -> String {
    let plain = text.replace(['\n', '\r', '\t'], " ");
    if plain.chars().count() <= limit {
        return plain;
    }
    plain.chars().take(limit - 1).chain(['…']).collect()
}

fn display(d: &Deck) {
    // Clock and meter values come from the same rendered frame.
    plate((230., 10., 326., 54.), 6., 0x0a0f0c, 0x142019);
    for ((x, caption), masks) in [
        (253., "TIME"),
        (352., "BAR"),
        (430., "BPM"),
        (507., "SWING %"),
    ]
    .into_iter()
    .zip(&d.clock)
    {
        label(caption, x + 17., 22., 9., 0xb3ce91);
        for (i, mask) in masks.iter().enumerate() {
            let offset = if caption == "TIME" && i > 1 { 7. } else { 0. };
            digit(mask, x + i as f64 * 15. + offset, 32., 1.);
        }
    }
    for y in [38., 46.] {
        plate((282., y, 2., 2.), 0.5, GREEN, GREEN);
    }

    let status = match d.status.as_str() {
        "RECORD" | "FAULT" => 0xff795d,
        "PLAYING" | "REPLAY" => GREEN,
        _ => INK,
    };
    label(&d.status, 620., 23., 12., status);
    label("OUT", 742., 23., 10., MUTED);
    plate((580., 36., 174., 20.), 3., 0x080b0b, 0x171b1b);
    for i in 0..22 {
        let color = if i >= d.level {
            0x24332a
        } else if i >= 20 {
            0xff6548
        } else if i >= 16 {
            AMBER
        } else {
            GREEN
        };
        plate((585. + 7.5 * i as f64, 40., 5.5, 12.), 0.5, color, color);
    }
    label(&short(&d.title, 27), 138., 131., 11., INK);
    label(&d.sequence, 507., 131., 11., GREEN);
    label(
        &d.take,
        143.,
        536.,
        11.,
        if d.take == "NO TAKE" || d.take == "TAKE" {
            GREEN
        } else {
            AMBER
        },
    );
    label(&d.info, 143., 555., 11., INK);
    label(
        &short(&d.message, 68),
        308.,
        595.,
        11.,
        if d.warning { AMBER } else { MUTED },
    );
    label(
        &d.health,
        681.,
        595.,
        11.,
        if d.timing { AMBER } else { INK },
    );
}

pub(crate) fn key(k: &Key, focused: bool) {
    let [_, _, w, h] = k.rect;
    let mid = w / 2.;
    let accent = match k.id.as_str() {
        "record" => 0xff7356,
        "save" | "score" | "stop" => AMBER,
        _ => GREEN,
    };
    let border = if focused { 0xe1f8af } else { 0x07080a };
    plate((0., 0., w, h), 5., border, border);
    if let Some(p) = &k.pad {
        let (top, bottom, ink) = if p.playing {
            (0xd9ff93, 0x99db46, 0x0c1b06)
        } else if p.selected {
            (0x445531, 0x232d1a, GREEN)
        } else if k.on {
            (0x45494a, 0x1a1e22, INK)
        } else {
            (0x303236, 0x141619, 0x969a98)
        };
        plate((2., 2., w - 4., h - 4.), 3., top, bottom);
        label(
            &p.number,
            mid,
            13.,
            10.,
            if p.playing {
                ink
            } else if p.selected {
                GREEN
            } else {
                MUTED
            },
        );
        label(&k.text, mid, 30., 12., ink);
        if p.accent {
            plate((5., 10., 5., 5.), 2.5, 0xffab47, 0xff7c2a);
        }
        if p.slide {
            line((w - 10., 16.), (w - 5., 10.), 1.5, ink);
            line((w - 9., 10.), (w - 5., 10.), 1.5, ink);
        }
        if p.gate > 0 {
            line((6., 43.), (w - 6., 43.), 2., 0x0a0f0e);
            line(
                (6., 43.),
                (6. + (w - 12.) * p.gate as f64 / 12., 43.),
                2.,
                if p.playing { INK } else { GREEN },
            );
        }
    } else {
        let (top, bottom) = if k.disabled && !k.on {
            (0x36383b, 0x222326)
        } else {
            (0x54565b, 0x141619)
        };
        plate((2., 2., w - 4., h - 4.), 3., top, bottom);
        let ink = if k.on {
            accent
        } else if k.disabled {
            0x85878b
        } else {
            INK
        };
        if k.on {
            line((mid - 13., 5.), (mid + 13., 5.), 2., accent);
        }
        if k.id == "record" {
            plate((11., 13., 7., 7.), 3.5, 0xff7652, 0xd73c2b);
        }
        label(
            &k.text,
            mid + if k.id == "record" { 4. } else { 0. },
            h / 2. + 1.,
            10.5,
            ink,
        );
    }
}
