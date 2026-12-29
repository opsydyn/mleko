//! Compare developed returns against the original Long Memory performance.
mod memory_demo;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    memory_demo::render(
        [
            (8, "Second-Nature", "Cues.json"),
            (6, "Literal", "Literal.cues.json"),
        ],
        |run, cue| cue["development_status"] = serde_json::json!(run.development_status()),
    )
}
