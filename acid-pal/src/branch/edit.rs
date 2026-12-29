use acid_pal::score::Transform;
use clap::{Args, Subcommand};

#[derive(Args)]
pub(crate) struct Edit {
    /// Current score revision.
    #[arg(long)]
    pub expect: u64,
    /// One-based stored pattern, including every appearance in the performance.
    #[arg(long)]
    pub pattern: usize,
    #[command(subcommand)]
    command: Change,
}

#[derive(Subcommand)]
enum Change {
    /// Generate a variation with independent amounts for four musical decisions.
    Vary {
        #[arg(long)]
        seed: u64,
        #[arg(long, default_value_t = 35)]
        octave: u8,
        #[arg(long, default_value_t = 30)]
        accent: u8,
        #[arg(long, default_value_t = 25)]
        slide: u8,
        #[arg(long, default_value_t = 40)]
        gate: u8,
    },
    /// Move by signed sixteenth notes. Positive moves right.
    Rotate {
        #[arg(allow_negative_numbers = true)]
        steps: i32,
    },
    /// Reverse note spans and slide directions. Keep ties with their attack.
    Reverse,
    /// Mirror pitches around a MIDI note.
    Invert { pivot: u8 },
    /// Shift the pitch of every attack in the pattern.
    Transpose {
        #[arg(allow_negative_numbers = true)]
        semitones: i8,
    },
    /// Vary gates, accents and octaves with a repeatable per-note probability.
    Mutate {
        #[arg(long)]
        seed: u64,
        #[arg(long, default_value_t = 15)]
        amount: u8,
    },
    /// Space this many accents evenly among the notes. Offset in note onsets.
    Accents {
        pulses: u8,
        #[arg(long, default_value_t = 0, allow_negative_numbers = true)]
        offset: i32,
    },
}

impl Edit {
    pub fn change(self) -> Transform {
        match self.command {
            Change::Vary {
                seed,
                octave,
                accent,
                slide,
                gate,
            } => Transform::Vary {
                seed,
                octave,
                accent,
                slide,
                gate,
            },
            Change::Rotate { steps } => Transform::Rotate { steps },
            Change::Reverse => Transform::Reverse {},
            Change::Invert { pivot } => Transform::Invert { pivot },
            Change::Transpose { semitones } => Transform::Transpose { semitones },
            Change::Mutate { seed, amount } => Transform::Mutate { seed, amount },
            Change::Accents { pulses, offset } => Transform::Accents { pulses, offset },
        }
    }
}
