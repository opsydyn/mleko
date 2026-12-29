"""Offline checks on report handling. Never opens an audio device."""
import json
import runpy
import unittest
from unittest.mock import patch
from subprocess import CompletedProcess
from pathlib import Path
from tempfile import TemporaryDirectory

check = runpy.run_path(str(Path(__file__).with_name("check-coreaudio.py")))

# Synthetic CPAL log, representing an uninterrupted full pass.
CLEAN = ("rate=48000 max_frames=512 min_frames=512 callbacks=7606 max_us=120.1 "
         "reported_xruns=0 over_budget=0 gaps_over_2x=0 starved=false "
         "interrupted=false rt_denied=false")


class Reports(unittest.TestCase):
    def test_clock_only_checks_audio_preroll_and_every_midi_dispatch(self):
        path = Path("compositions/ap-001/pressure-evolution.json")
        port = "IAC Driver Bus 1"
        command = check["playback"](512, False, path, loops=2, clock_port=port)
        self.assertEqual(command, ["target/release/acid-pal", "perform", str(path),
                                   "--buffer-frames", "512", "--loops", "2",
                                   "--clock-only", "--port", port])
        for period, count in [(512, 5627), (256, 11254)]:
            log = CLEAN.replace("512", str(period)).replace("7606", str(count))
            log += " host_dispatches=3458 packets=3458 expected_packets=3458"
            self.assertFalse(check["failures"](log, period, 36, 144, clock_only=True))
            row = check["result"](log.replace("host_dispatches=3458", "host_dispatches=3457"),
                                  period, 1, 0, 36, 144, clock_only=True)
            self.assertEqual(row["issues"], ["host_dispatches"])
        # Last Stop falls exactly on a period boundary and needs another callback.
        self.assertEqual(check["expected_callbacks"](4, 120, 48000, 1000, clock_only=True), 386)

    def test_clock_failure_never_restarts_a_receiver(self):
        failed = CompletedProcess([], 1, "reported_xruns=1 interrupted=false")
        with TemporaryDirectory() as tmp:
            report = Path(tmp, "clock.json")
            args = ["check-coreaudio.py", "--clock-only-port", "isolated", "--passes", "2",
                    "--report", str(report)]
            calls = [CompletedProcess([], 0), CompletedProcess([], 0, "bars=36 bpm=144"), failed]
            with patch("sys.platform", "darwin"), patch("sys.argv", args), \
                    patch("subprocess.run", side_effect=calls) as run, patch("builtins.print"):
                self.assertEqual(check["main"](), 1)
                self.assertEqual(run.call_count, 3)
            rows = json.loads(report.read_text())["results"]
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["clockOnly"])
        self.assertIn("reported_xruns", rows[0]["issues"])
        self.assertNotIn("isolated", json.dumps(rows))

    def test_evolution_uses_selected_period_and_score(self):
        path = Path("compositions/ap-001/pressure-evolution.json")
        for frames in (256, 512):
            command = check["playback"](frames, False, path, evolution=True)
            self.assertEqual(command[2:], [str(path), "--buffer-frames", str(frames), "--evolution"])

    def test_fitted_uses_the_same_period_and_score(self):
        direct = check["playback"](256, False)
        self.assertEqual(direct[-2:], ["--buffer-frames", "256"])
        self.assertNotIn("--fitted", direct)
        self.assertEqual(check["playback"](256, True), [*direct, "--fitted"])

    def test_exported_score_and_repeated_chain(self):
        bars, bpm = check["duration"]("revision=0 bars=8 bpm=142 swing=52", 6)
        self.assertEqual((bars, bpm), (48, 142))
        self.assertFalse(check["failures"](CLEAN, 512, bars, bpm))
        self.assertIn("incomplete playback", check["failures"](CLEAN, 512, 8, bpm))
        cmd = check["playback"](512, True, Path("Bank/Saw/Pressure.line.json"), 6)
        self.assertEqual(cmd[2:], ["Bank/Saw/Pressure.line.json", "--buffer-frames", "512",
                                   "--loops", "6", "--fitted"])
        with self.assertRaises(ValueError):
            check["duration"]("bars=16 bpm=142", 17)

    def test_motion_and_early_stop_use_the_correct_time_base(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp, "Pressure.motion.json")
            cmd = check["playback"](256, True, "line.json", 2, path)
            self.assertEqual(cmd[-3:], ["--motion", str(path), "--fitted"])
            path.write_text('{"take":{"frames":649014}}')
            self.assertIsNone(check["short_duration"](path, 48, 142, 6))
            path.write_text('{"take":{"frames":48001}}')
            short = check["short_duration"](path, 8, 142, 1)
            self.assertEqual(short, 48001)
            for rate, count in [(44100, 87), (48000, 94), (96000, 188)]:
                log = CLEAN.replace("48000", str(rate)).replace("7606", str(count))
                self.assertFalse(check["failures"](log, 512, 8, 142, short))
            with self.assertRaises(ValueError):
                check["short_duration"](path, 16, 142, 2)

    def test_callback_count_uses_the_device_rate_and_actual_tempo(self):
        # Four bars at 120 BPM occupy exactly eight seconds.
        for rate in (44100, 48000, 96000):
            count = (8 * rate + 511) // 512
            log = CLEAN.replace("48000", str(rate)).replace("7606", str(count))
            self.assertEqual(check["failures"](log, 512, 4, 120), [])
            self.assertIn("incomplete playback", check["failures"](log, 512, 4, 121))
        bad = CLEAN.replace("48000", "unknown").replace("interrupted=false", "interrupted=true")
        self.assertCountEqual(check["failures"](bad, 512), ["interrupted", "incomplete playback"])

    def test_full_pass_and_mismatched_size(self):
        self.assertFalse(check["failures"](CLEAN, 512))
        self.assertCountEqual(check["failures"](CLEAN, 256),
                              ["min_frames", "max_frames", "incomplete playback"])
        self.assertIn("incomplete playback", check["failures"]("", 512))

    def test_failed_pass_survives_json(self):
        report = CLEAN.replace("xruns=0", "xruns=3").replace("starved=false", "starved=true")
        row = check["result"](report, 512, 1, 1)
        with TemporaryDirectory() as tmp:
            path = Path(tmp, "check.json")
            self.assertEqual(check["finish"]([row], path, 1), 1)
            saved = json.loads(path.read_text())["results"][0]
        self.assertEqual(saved["metrics"]["reported_xruns"], 3)
        self.assertIs(saved["metrics"]["starved"], True)
        self.assertEqual(saved["metrics"]["max_us"], 120.1)
        self.assertCountEqual(saved["issues"], ["reported_xruns", "starved", "playback error"])


if __name__ == "__main__":
    unittest.main()
