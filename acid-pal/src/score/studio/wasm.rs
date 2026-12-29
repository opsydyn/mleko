//! Worker-only bridge. Returned views expire at the next request.
use super::{Archive, Request, Score, audition_plan, transact};
use crate::{Transport, midi::Route};
use std::cell::RefCell;

#[derive(Default)]
struct Exchange {
    input: Vec<u8>,
    output: Vec<u8>,
    pcm: Vec<f32>,
    midi: Vec<u8>,
}

thread_local! { static DATA:RefCell<Exchange> = RefCell::default(); }

#[unsafe(no_mangle)]
pub extern "C" fn input_bytes(n: usize) -> *mut u8 {
    if n > 4 * 1024 * 1024 {
        return std::ptr::null_mut();
    }
    DATA.with_borrow_mut(|d| {
        d.input.resize(n, 0);
        d.input.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn review() -> *const u8 {
    DATA.with_borrow_mut(|d| {
        let result = serde_json::from_slice::<(Archive, Request)>(&d.input)
            .map_err(super::Error::from)
            .and_then(|(archive, action)| transact(archive, action));
        d.output = match result {
            Ok(view) => serde_json::to_vec(&view).expect("serializable review"),
            Err(e) => serde_json::to_vec(&e.to_string()).expect("serializable error"),
        };
        d.output.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn output_len() -> usize {
    DATA.with_borrow(|d| d.output.len())
}

#[unsafe(no_mangle)]
pub extern "C" fn audition(frames: usize) -> *const f32 {
    DATA.with_borrow_mut(|d| {
        d.midi.clear();
        let Some(plan) = std::str::from_utf8(&d.input)
            .ok()
            .and_then(|text| Score::parse(text).ok())
            .and_then(|s| audition_plan(&s).ok())
        else {
            return std::ptr::null();
        };
        if plan.frames() != frames as u64 {
            return std::ptr::null();
        }
        // Use this exact audition's tempo, swing and repeat count for the ZIP.
        d.midi = Route::new("generic", Some(1), None, false)
            .expect("fixed channel 1 route")
            .smf(&plan);
        d.pcm.resize(frames, 0.);
        let mut transport = Transport::new(plan);
        for chunk in d.pcm.chunks_mut(128) {
            transport.fill(chunk, 1);
        }
        d.pcm.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn audition_midi() -> *const u8 {
    DATA.with_borrow(|d| d.midi.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn midi_len() -> usize {
    DATA.with_borrow(|d| d.midi.len())
}
