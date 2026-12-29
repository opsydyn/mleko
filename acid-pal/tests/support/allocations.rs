use std::{
    alloc::{GlobalAlloc, Layout, System},
    cell::Cell,
};

struct Counting;
// The test runner may allocate concurrently on its own thread. A const
// counter with no destructor requires no lazy allocation on the audio thread.
thread_local! {
    pub(super) static CALLS: Cell<usize> = const { Cell::new(0) };
}
#[global_allocator]
static ALLOC: Counting = Counting;

// SAFETY: forward every layout and pointer unmodified to the system allocator.
// Updating a non-dropping thread-local integer never calls the allocator.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        CALLS.set(CALLS.get().wrapping_add(1));
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        CALLS.set(CALLS.get().wrapping_add(1));
        unsafe { System.dealloc(ptr, layout) }
    }
}
