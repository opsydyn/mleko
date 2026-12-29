//! Track successful writes only. A CC with the same number as a held key
//! must never cancel its release, even if the next packet fails mid-slide.
pub(super) struct Delivery {
    channel: u8,
    held: [bool; 128],
    running: bool,
}

impl Delivery {
    pub(super) fn new(channel: u8) -> Self {
        Self {
            channel: channel - 1,
            held: [false; 128],
            running: false,
        }
    }

    pub(super) fn sent(&mut self, bytes: &[u8]) {
        match bytes {
            [0xfa] => self.running = true,
            [0xfc] => self.running = false,
            [status, pitch, velocity] if status & 0x0f == self.channel => match status & 0xf0 {
                0x90 => self.held[*pitch as usize] = *velocity != 0,
                0x80 => self.held[*pitch as usize] = false,
                _ => {}
            },
            _ => {}
        }
    }

    pub(super) fn cleanup(&self, mut send: impl FnMut(&[u8])) {
        for (pitch, held) in self.held.iter().enumerate() {
            if *held {
                send(&[0x80 | self.channel, pitch as u8, 0]);
            }
        }
        if self.running {
            send(&[0xfc]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn controllers_and_partial_slides_do_not_lose_held_keys() {
        let mut tx = Delivery::new(3);
        tx.sent(&[0xfa]);
        tx.sent(&[0x92, 74, 120]);
        tx.sent(&[0xb2, 74, 0]);
        tx.sent(&[0x92, 71, 78]);
        tx.sent(&[0xb2, 71, 90]);
        tx.sent(&[0x81, 71, 0]);
        let mut cleanup = vec![];
        tx.cleanup(|b| cleanup.push(b.to_vec()));
        assert_eq!(cleanup, [vec![0x82, 71, 0], vec![0x82, 74, 0], vec![0xfc]]);
        tx.sent(&[0x92, 71, 0]);
        tx.sent(&[0x82, 74, 0]);
        tx.sent(&[0xfc]);
        tx.cleanup(|_| panic!("duplicate stop or release"));
        Delivery::new(1).cleanup(|_| panic!("transport never started"));
    }
}
