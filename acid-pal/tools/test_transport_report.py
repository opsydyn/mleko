"""Synthetic log fixtures only. These tests never launch JACK."""
import unittest

from report_transport import result


def clean(period=512):
    callbacks = {512: 5627, 256: 11254}[period]
    counters = "gaps_over_2x=0 over_budget=0 reported_xruns=0"
    return f"""test audio_disconnect_releases_hardware ... expected_packets=300 {counters}
test clock_only_with_receiver_compensation ... expected_packets=194 {counters}
test full_pressure_and_s1_automation ... rate=48000 audio_start=833 midi_start=833 frames=2880000 packets=4962 expected_packets=4962 callbacks={callbacks} min_frames={period} max_frames={period} {counters}
compared_frames=2880000 differing_frames=0 midi_packets=4962 lead_frames=0
test result: ok. 3 passed; 0 failed
JACK server starting in non-realtime mode
Jack main caught signal 2
"""


class Reports(unittest.TestCase):
    def test_exact_complete_run_at_each_period(self):
        for period in (512, 256):
            self.assertTrue(result(clean(period), period)["passed"])

    def test_client_or_server_xrun_is_a_failure_even_with_all_frames(self):
        for log in (clean() + "JackTimedDriver::Process XRun = 15 usec\n",
                    clean().replace("reported_xruns=0", "reported_xruns=1", 1),
                    clean().replace("gaps_over_2x=0", "gaps_over_2x=1"),
                    clean().replace("over_budget=0", "over_budget=1")):
            row = result(log, 512)
            self.assertFalse(row["passed"])
            self.assertEqual(row["graph_issues"], [])
            self.assertTrue(row["timing_issues"])

    def test_corruption_and_incomplete_logs_cannot_pass(self):
        for log in ("", clean() * 2, clean(256), clean().split("Jack main")[0],
                    clean().replace("differing_frames=0", "differing_frames=3"),
                    clean().replace("midi_packets=4962", "midi_packets=4961"),
                    clean().replace("callbacks=5627", "callbacks=562"),
                    clean().replace("reported_xruns=0", "reported_xruns=0?")):
            self.assertFalse(result(log, 512)["passed"])


if __name__ == "__main__":
    unittest.main()
