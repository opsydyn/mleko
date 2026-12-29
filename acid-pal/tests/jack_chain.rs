#![cfg(all(feature = "arrangement", feature = "jack"))]
//! Clock the web instrument's underlying renderer from a private JACK dummy
//! server. No hardware ports. Simulate a launch and multiple turns per bar.
//! The buffered control plays identical samples with no live synthesis.
use acid_pal::{
    score::Score,
    studio::{
        EVOLUTION,
        chain::{Chain, Cue},
    },
};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

struct Xruns(u64);
impl jack::NotificationHandler for Xruns {
    fn xrun(&mut self, _: &jack::Client) -> jack::Control {
        self.0 += 1;
        jack::Control::Continue
    }
}

struct Sink {
    chain: Chain,
    pcm: Vec<f32>,
    prepared: Option<Vec<f32>>,
    period: usize,
    costs: Vec<u64>,
    cpu: Vec<u64>,
    first_policy: Option<i32>,
    last_policy: Option<i32>,
    previous: Option<Instant>,
    gaps: Vec<u64>,
    launches: usize,
    done: Arc<AtomicBool>,
}

// Linux diagnostics only. Neither clock is part of the production renderer.
#[cfg(target_os = "linux")]
fn thread_ns() -> Option<u64> {
    let mut time = std::mem::MaybeUninit::uninit();
    // SAFETY: the successful call initializes one timespec in our stack slot.
    unsafe {
        if libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, time.as_mut_ptr()) != 0 {
            return None;
        }
        let time = time.assume_init();
        Some(time.tv_sec as u64 * 1_000_000_000 + time.tv_nsec as u64)
    }
}

#[cfg(target_os = "linux")]
fn policy() -> Option<i32> {
    // SAFETY: pid 0 queries this calling thread. No policy is changed.
    let kind = unsafe { libc::sched_getscheduler(0) };
    (kind >= 0).then_some(kind)
}

#[cfg(not(target_os = "linux"))]
fn thread_ns() -> Option<u64> {
    None
}
#[cfg(not(target_os = "linux"))]
fn policy() -> Option<i32> {
    None
}

impl Sink {
    fn synthesize(&mut self) -> Result<(), ()> {
        let bar = self.chain.bar();
        if bar > self.launches && bar < 36 {
            let cue = match bar % 4 {
                0 => Cue::Return,
                1 => Cue::Fill(4),
                2 => Cue::Latch(10),
                _ => Cue::Fill(17),
            };
            self.chain.queue(cue).map_err(|_| ())?;
            self.launches += 1;
        }
        let offset = self.chain.position() as usize;
        if offset.is_multiple_of(1024) {
            let k = offset / 1024;
            let v = (k % 51) as f64 / 50.;
            let mut held = [
                Some(115. + 900. * v),
                Some(0.65 + 0.34 * v),
                Some(v),
                Some(110. + 210. * v),
                Some(1. - v),
            ];
            held[k % 5] = None;
            self.chain.set(held).map_err(|_| ())?;
        }
        self.chain.fill(&mut self.pcm[offset..offset + self.period]);
        Ok(())
    }

    fn prepare(&mut self) {
        while !self.chain.finished() {
            self.synthesize().unwrap();
        }
        let empty = vec![f32::NAN; self.pcm.len()];
        self.prepared = Some(std::mem::replace(&mut self.pcm, empty));
    }
}

impl jack::ProcessHandler for Sink {
    fn process(&mut self, _: &jack::Client, scope: &jack::ProcessScope) -> jack::Control {
        let offset = self.costs.len() * self.period;
        if offset == self.pcm.len() {
            return jack::Control::Continue;
        }
        if scope.n_frames() as usize != self.period {
            return jack::Control::Quit;
        }
        if offset == 0 {
            self.first_policy = policy();
        }
        let start = Instant::now();
        let cpu = thread_ns();
        if let Some(t) = self.previous.replace(start) {
            self.gaps.push(start.duration_since(t).as_nanos() as u64);
        }
        let end = offset + self.period;
        if let Some(prepared) = &self.prepared {
            self.pcm[offset..end].copy_from_slice(&prepared[offset..end]);
        } else if self.synthesize().is_err() {
            return jack::Control::Quit;
        }
        if let Some((a, b)) = cpu.zip(thread_ns()) {
            self.cpu.push(b.saturating_sub(a));
        }
        self.costs.push(start.elapsed().as_nanos() as u64);
        if end == self.pcm.len() {
            self.last_policy = policy();
            self.done.store(true, Ordering::Release);
        }
        jack::Control::Continue
    }
}

// gaps[i] is the interval from start i to start i+1. Compare it with fill i
// before sorting costs. The remaining interval includes JACK and scheduling.
fn long_intervals(gaps: &[u64], costs: &[u64], period: usize) -> Vec<(usize, u64, u64)> {
    assert_eq!(gaps.len() + 1, costs.len());
    gaps.iter()
        .zip(costs)
        .enumerate()
        .filter_map(|(i, (&gap, &fill))| {
            (gap * 48000 > 2_000_000_000 * period as u64).then_some(((i + 1) * period, gap, fill))
        })
        .collect()
}

#[test]
fn callback_delays_use_the_preceding_fill_and_exact_two_period_threshold() {
    let gaps = [21_333_333, 21_333_334, 30_000_000];
    let costs = [1, 200_000, 12_000_000, 3];
    assert_eq!(
        long_intervals(&gaps, &costs, 512),
        [(1024, 21_333_334, 200_000), (1536, 30_000_000, 12_000_000)]
    );
}

// Linux guest CPU time, sampled only outside the callback. Guest and
// guest_nice duplicate time already included in the first two fields.
fn cpu_ticks() -> Option<(u64, u64)> {
    let stat = std::fs::read_to_string("/proc/stat").ok()?;
    let mut fields = stat.lines().next()?.split_whitespace();
    if fields.next()? != "cpu" {
        return None;
    }
    let mut ticks = [0u64; 8];
    for tick in &mut ticks {
        *tick = fields.next()?.parse().ok()?;
    }
    Some((ticks.iter().sum(), ticks[7]))
}

#[test]
#[ignore = "requires the private server from tools/check-jack.sh --chain"]
fn clocked_chain() {
    let period: usize = std::env::var("ACID_TEST_PERIOD").unwrap().parse().unwrap();
    let buffered = std::env::var("ACID_TEST_BUFFERED").as_deref() == Ok("1");
    let score = Score::parse(EVOLUTION).unwrap();
    let chain = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let frames = chain.frames() as usize;
    let callbacks = frames.div_ceil(period);
    let done = Arc::new(AtomicBool::new(false));
    let mut sink = Sink {
        chain,
        pcm: vec![f32::NAN; callbacks * period],
        prepared: None,
        period,
        costs: Vec::with_capacity(callbacks),
        cpu: Vec::with_capacity(callbacks),
        first_policy: None,
        last_policy: None,
        previous: None,
        gaps: Vec::with_capacity(callbacks - 1),
        launches: 0,
        done: done.clone(),
    };
    if buffered {
        sink.prepare();
    }
    let (client, _) =
        jack::Client::new("acid-pal-chain", jack::ClientOptions::NO_START_SERVER).unwrap();
    assert_eq!(client.sample_rate(), 48000);
    assert_eq!(client.buffer_size() as usize, period);
    let start_ticks = cpu_ticks();
    let running = client.activate_async(Xruns(0), sink).unwrap();
    let deadline = Instant::now() + Duration::from_secs(80);
    while !done.load(Ordering::Acquire) {
        assert!(Instant::now() < deadline, "timed out");
        std::thread::sleep(Duration::from_millis(50));
    }
    let (_, xruns, mut sink) = running.deactivate().unwrap();
    let ticks = start_ticks.zip(cpu_ticks()).and_then(|((a, s), (b, t))| {
        Some(serde_json::json!({"total_ticks":b.checked_sub(a)?, "steal_ticks":t.checked_sub(s)?}))
    });
    assert_eq!(sink.costs.len(), callbacks);
    assert!(sink.chain.finished());
    assert_eq!(sink.launches, 35);
    let take = sink.chain.take().unwrap();
    let mut replay = Chain::replay(&take, 48000).unwrap();
    let mut block = [0.; 128];
    let mut different = 0;
    for expected in sink.pcm[..frames].chunks(128) {
        replay.fill(&mut block);
        different += expected
            .iter()
            .zip(block)
            .filter(|(a, b)| a.to_bits() != b.to_bits())
            .count();
    }
    let budget_ns = period as u64 * 1_000_000_000 / 48000;
    let cpu = (sink.cpu.len() == callbacks).then(|| {
        let mut separated = 0;
        let mut max_difference = 0;
        for (&wall, &cpu) in sink.costs.iter().zip(&sink.cpu) {
            max_difference = max_difference.max(wall.saturating_sub(cpu));
            separated += usize::from(wall > budget_ns && cpu <= budget_ns);
        }
        sink.cpu.sort_unstable();
        serde_json::json!({
            "p99_us":sink.cpu[callbacks*99/100]/1000,
            "max_us":sink.cpu[callbacks-1]/1000,
            "over_budget":sink.cpu.iter().filter(|&&t| t > budget_ns).count(),
            "wall_only_over_budget":separated, "max_wall_minus_cpu_us":max_difference/1000
        })
    });
    #[cfg(target_os = "linux")]
    let rt = [sink.first_policy, sink.last_policy]
        .into_iter()
        .all(|p| matches!(p, Some(libc::SCHED_FIFO | libc::SCHED_RR)));
    #[cfg(not(target_os = "linux"))]
    let rt = false;
    let mut delays = long_intervals(&sink.gaps, &sink.costs, period);
    delays.sort_unstable_by_key(|&(_, gap, _)| std::cmp::Reverse(gap));
    let on_time = delays
        .iter()
        .filter(|&&(_, _, fill)| fill <= budget_ns)
        .count();
    let longest: Vec<_> = delays
        .iter()
        .take(8)
        .map(|&(frame, gap, fill)| {
            serde_json::json!({
                "frame":frame, "gap_us":gap/1000, "previous_fill_us":fill/1000,
                "outside_fill_us":gap.saturating_sub(fill)/1000,
            })
        })
        .collect();
    sink.costs.sort_unstable();
    let late = sink
        .costs
        .iter()
        .filter(|&&ns| ns * 48000 > 1_000_000_000 * period as u64)
        .count();
    println!(
        "jack_chain {}",
        serde_json::json!({
            "buffered":buffered,"linux_cpu":ticks,
            "thread_cpu":cpu,"scheduler":[sink.first_policy,sink.last_policy],"realtime":rt,
            "rate":48000,"frames":frames,"period":period,"callbacks":callbacks,"launches":sink.launches,
            "moves":take.move_count(),"xruns":xruns.0,"over_budget":late,"gaps_over_2x":delays.len(),
            "gaps_after_on_time_fill":on_time, "longest_delays":longest,
            "max_gap_us":sink.gaps.iter().max().unwrap()/1000,"max_fill_us":sink.costs[callbacks-1]/1000,
            "p99_us":sink.costs[callbacks*99/100]/1000,"replay_different_samples":different
        })
    );
    if std::env::var("ACID_JACK_RT").as_deref() == Ok("1") {
        assert!(rt, "the JACK callback did not run under FIFO or RR");
    }
    assert_eq!(different, 0);
    assert_eq!(late, 0);
    assert_eq!(xruns.0, 0);
}
