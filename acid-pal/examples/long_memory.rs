//! Compare the same performance with and without literal motif returns.
mod memory_demo;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    memory_demo::render(
        [
            (6, "Long-Memory", "Cues.json"),
            (4, "Memory-Off", "Memory-Off.cues.json"),
        ],
        |_, _| {},
    )
}
