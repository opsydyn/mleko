//! One instance per worklet. Only initialisation constructs a plan and allocates memory.
use super::{CAPACITY, Move, Player, Repeat};
use std::cell::RefCell;

const BLOCK: usize = 128;

struct Host {
    player: Player,
    order: [u8; super::grid::MAX_CHAIN],
    // The build measures all four stems. Playback uses only the first BLOCK.
    pcm: [f32; BLOCK * 4],
    staged: Vec<Move>,
    initial: [Option<f64>; 5],
}

thread_local! {
    static AUDIO: RefCell<Option<Host>> = const { RefCell::new(None) };
}

fn with_host<T>(f: impl FnOnce(&mut Host) -> T) -> T {
    AUDIO.with_borrow_mut(|slot| f(slot.as_mut().expect("call init first")))
}

#[unsafe(no_mangle)]
pub extern "C" fn init(fitted: bool, loops: bool) -> *const f32 {
    let player = if fitted && loops {
        Player::fitted_loops()
    } else if fitted {
        Player::fitted_comparison()
    } else {
        Player::new()
    };
    install(player.expect("checked Pressure score"))
}

fn install(player: Player) -> *const f32 {
    AUDIO.set(Some(Host {
        player,
        order: [0; super::grid::MAX_CHAIN],
        pcm: [0.; BLOCK * 4],
        staged: Vec::with_capacity(CAPACITY),
        initial: [None; 5],
    }));
    with_host(|host| host.pcm.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn reused_frames() -> f64 {
    with_host(|h| h.player.reused_frames() as f64)
}

#[unsafe(no_mangle)]
pub extern "C" fn render(n: usize) {
    with_host(|h| h.player.fill(&mut h.pcm[..n.min(BLOCK)]));
}

#[unsafe(no_mangle)]
pub extern "C" fn render_stems(n: usize) {
    with_host(|h| {
        for samples in &mut h.pcm.as_chunks_mut::<4>().0[..n.min(BLOCK)] {
            *samples = h.player.stems();
        }
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn control(index: usize, value: f64) -> bool {
    with_host(|h| h.player.set(index, (value != -1.).then_some(value)).is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn revised() -> bool {
    with_host(|h| h.player.revised())
}

#[unsafe(no_mangle)]
pub extern "C" fn select(revised: bool, square: bool) {
    with_host(|h| h.player.select(revised, square));
}

#[unsafe(no_mangle)]
pub extern "C" fn compare_accent(on: bool) {
    with_host(|h| h.player.compare_accent(on));
}

#[unsafe(no_mangle)]
pub extern "C" fn play(on: bool) {
    with_host(|h| h.player.play(on));
}

#[unsafe(no_mangle)]
pub extern "C" fn cue(bar: usize) -> bool {
    with_host(|h| h.player.cue(bar).is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn repeat(mode: u32) {
    with_host(|h| {
        h.player.set_repeat(match mode {
            1 => Repeat::Score,
            2 => Repeat::TwoBars,
            3 => Repeat::Alternate,
            _ => Repeat::Off,
        })
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn frame() -> u32 {
    with_host(|h| h.player.position())
}

#[unsafe(no_mangle)]
pub extern "C" fn frames() -> u32 {
    with_host(|h| h.player.frames())
}

#[unsafe(no_mangle)]
pub extern "C" fn running() -> bool {
    with_host(|h| h.player.running())
}

#[unsafe(no_mangle)]
pub extern "C" fn peak() -> f32 {
    with_host(|h| h.player.take_peak())
}

#[unsafe(no_mangle)]
pub extern "C" fn panel(index: usize) -> f64 {
    with_host(|h| h.player.panel()[index])
}

#[unsafe(no_mangle)]
pub extern "C" fn held(index: usize) -> f64 {
    with_host(|h| h.player.held(index).unwrap_or(-1.))
}

#[unsafe(no_mangle)]
pub extern "C" fn steps_waiting() -> bool {
    with_host(|h| h.player.steps_waiting())
}

#[unsafe(no_mangle)]
pub extern "C" fn record() {
    with_host(|h| h.player.record());
}

#[unsafe(no_mangle)]
pub extern "C" fn replay() -> bool {
    with_host(|h| h.player.replay())
}

#[unsafe(no_mangle)]
pub extern "C" fn mode() -> u32 {
    with_host(|h| h.player.mode() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn take_frames() -> u32 {
    with_host(|h| h.player.take_frames())
}

#[unsafe(no_mangle)]
pub extern "C" fn take_progress() -> u32 {
    with_host(|h| h.player.take_progress())
}

#[unsafe(no_mangle)]
pub extern "C" fn take_bar() -> usize {
    with_host(|h| h.player.take.bar)
}

#[unsafe(no_mangle)]
pub extern "C" fn take_full() -> bool {
    with_host(|h| h.player.take.full)
}

#[unsafe(no_mangle)]
pub extern "C" fn take_count() -> usize {
    with_host(|h| h.player.moves().len())
}

#[unsafe(no_mangle)]
pub extern "C" fn initial(index: usize) -> f64 {
    with_host(|h| h.player.take.initial[index].unwrap_or(-1.))
}

#[unsafe(no_mangle)]
pub extern "C" fn movement(i: usize, column: usize) -> f64 {
    with_host(|h| {
        let m = h.player.moves()[i];
        match column {
            0 => m.frame.into(),
            1 => m.index as f64,
            _ => m.value.unwrap_or(-1.),
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stage_start(index: usize, target: f64) {
    with_host(|h| {
        if index == 0 {
            h.staged.clear();
        }
        h.initial[index] = (target != -1.).then_some(target);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stage_move(frame: u32, index: usize, target: f64) -> bool {
    with_host(|h| {
        if h.staged.len() == CAPACITY {
            return false;
        }
        h.staged.push(Move {
            frame,
            index,
            value: (target != -1.).then_some(target),
        });
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn load_take(bar: usize, frames: u32) -> bool {
    with_host(|h| {
        h.player
            .load_take(bar, frames, h.initial, &h.staged)
            .is_ok()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn edit_bar(bar: usize) -> bool {
    with_host(|h| h.player.edit_bar(bar).is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn edit_cell(index: usize, pitch: i32, accent: bool, slide: bool, gate: u8) -> bool {
    with_host(|h| {
        h.player
            .edit_cell(index, pitch, accent, slide, gate)
            .is_ok()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn step_index() -> usize {
    with_host(|h| h.player.step_index())
}

#[unsafe(no_mangle)]
pub extern "C" fn pattern_cell(
    slot: usize,
    index: usize,
    pitch: i32,
    accent: bool,
    slide: bool,
    gate: u8,
) -> bool {
    with_host(|h| {
        h.player
            .pattern_cell(slot, index, pitch, accent, slide, gate)
            .is_ok()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn begin_copy(slot: usize) {
    with_host(|h| h.player.begin_copy(slot));
}

/// The worklet gets this address once. Staging cannot disturb the live order.
#[unsafe(no_mangle)]
pub extern "C" fn order_ptr() -> *mut u8 {
    with_host(|h| h.order.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn launch(length: usize) -> bool {
    with_host(|h| length <= h.order.len() && h.player.launch(&h.order[..length]).is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn preview() -> bool {
    with_host(|h| h.player.preview().is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn pattern_slot() -> usize {
    with_host(|h| h.player.pattern_slot())
}

#[unsafe(no_mangle)]
pub extern "C" fn queued_slot() -> usize {
    with_host(|h| h.player.queued_slot())
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_position() -> usize {
    with_host(|h| h.player.chain_position())
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_length() -> usize {
    with_host(|h| h.player.chain_length())
}

// The export worker builds a new instance from the exact same standalone
// score it puts in the ZIP. Never invoked on a live audio instance.
thread_local! {
    static LINE: RefCell<[u8; 32768]> = const { RefCell::new([0; 32768]) };
}

#[unsafe(no_mangle)]
pub extern "C" fn line_ptr() -> *mut u8 {
    LINE.with_borrow_mut(|s| s.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn init_line(bytes: usize, fitted: bool) -> *const f32 {
    LINE.with_borrow(|s| {
        s.get(..bytes)
            .and_then(|data| std::str::from_utf8(data).ok())
            .and_then(|json| crate::score::Score::parse(json).ok())
            .and_then(|score| Player::build(&score, fitted).ok())
            .map_or(std::ptr::null(), install)
    })
}

// Isolated from the four-path editor. The worklet constructs this once
// before activation and reuses the same block for every render call.
struct Single {
    player: super::Solo,
    pcm: [f32; BLOCK],
}
thread_local! {
    static SINGLE: RefCell<Option<Single>> = const { RefCell::new(None) };
}

#[unsafe(no_mangle)]
pub extern "C" fn solo_init(square: bool, loops: usize) -> *const f32 {
    let wave = if square {
        crate::score::Wave::Square
    } else {
        crate::score::Wave::Saw
    };
    let Ok(player) = super::Solo::evolution(wave, loops) else {
        return std::ptr::null();
    };
    SINGLE.set(Some(Single {
        player,
        pcm: [0.; BLOCK],
    }));
    SINGLE.with_borrow(|s| s.as_ref().unwrap().pcm.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn solo_render(n: usize) -> u32 {
    SINGLE.with_borrow_mut(|s| {
        let h = s.as_mut().unwrap();
        h.player.fill(&mut h.pcm[..n.min(BLOCK)]);
        h.player.position() as u32
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn solo_control(index: usize, value: f64) -> bool {
    SINGLE.with_borrow_mut(|s| {
        s.as_mut()
            .unwrap()
            .player
            .control(index, (value != -1.).then_some(value))
            .is_ok()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn solo_panel(index: usize) -> f64 {
    SINGLE.with_borrow(|s| {
        s.as_ref()
            .unwrap()
            .player
            .panel()
            .get(index)
            .copied()
            .unwrap_or(-1.)
    })
}
