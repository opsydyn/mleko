//! Device-free partner for player/check_native_chain.py. Advance at the
//! driver's pace. This exercises the real queue, renderer and take handoff,
//! but its callback timing has no relationship to hardware performance.
use super::*;
use std::io::{self, BufRead};

#[test]
#[ignore = "run via player/check_native_chain.py"]
fn offline_bridge() {
    let mut live = None;
    let rate = 44100;
    for line in io::stdin().lock().lines() {
        let Envelope { id, request } = serde_json::from_str(&line.unwrap()).unwrap();
        let result = match request {
            Request::Start(start) => {
                assert!(live.is_none());
                let (panel, audio) = audio::prepare(&start, rate, 2).unwrap();
                live = Some((id, panel, audio, vec![0.; start.requested as usize * 2]));
                json!({"rate":rate}).to_string()
            }
            Request::Close => {
                assert_eq!(live.take().unwrap().0, id);
                "{}".to_string()
            }
            _ => {
                let (session, panel, audio, buffer) = live.as_mut().unwrap();
                assert_eq!(*session, id);
                if matches!(request, Request::Read) {
                    for _ in 0..(8192 / buffer.len()) {
                        audio.fill(buffer, Duration::ZERO);
                        assert!(buffer.iter().all(|x| x.is_finite()));
                    }
                    panel.read().unwrap()
                } else {
                    panel.send(request).unwrap();
                    "{}".to_string()
                }
            }
        };
        println!("ACID-REPLY {result}");
    }
    assert!(live.is_none());
}
