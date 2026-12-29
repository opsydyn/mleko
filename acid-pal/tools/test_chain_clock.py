"""The timing report must fail closed even when a command exits cleanly."""
import json
import unittest
from verify_chain_clock import assess


class TimingReport(unittest.TestCase):
    def report(self, *, status=0, suffix='', external=False, realtime=True, **updates):
        body = dict(rate=48000, period=512, buffered=False, frames=2880000,
                    callbacks=5625, launches=35, moves=14064, realtime=realtime,
                    replay_different_samples=0, over_budget=0, xruns=0, gaps_over_2x=0)
        line = 'test clocked_chain ... jack_chain '+json.dumps(dict(body, **updates))+'\n'+suffix
        return assess(line, status, 512, False, True, external)

    def test_strict_checks_independent_failures(self):
        self.assertTrue(self.report()['passed'])
        for field in ('period','callbacks','launches','moves','rate','frames','xruns',
                      'over_budget','gaps_over_2x','replay_different_samples','buffered'):
            self.assertFalse(self.report(**{field:1})['passed'], field)
        self.assertFalse(self.report(status=1)['passed'])
        self.assertFalse(self.report(realtime=False)['passed'])
        self.assertFalse(self.report(suffix='Process XRun = 15 usec')['passed'])

    def test_host_accounting_is_optional_and_independent(self):
        self.assertIsNone(self.report()['cgroup_throttle'])
        probe = self.report(suffix='cgroup_throttle 8 100\ncgroup_throttle 10 324\n')
        self.assertEqual(probe['cgroup_throttle'], dict(periods=2, microseconds=224))
        self.assertTrue(probe['passed'])

    def test_missing_evidence(self):
        row = assess('Scheduling denied', 1, 512, True, True, False)
        self.assertFalse(row['passed'])
        self.assertIsNone(row['measurement'])
        self.assertIsNone(row['server_xruns'])
        self.assertIsNone(self.report(external=True)['server_xruns'])


if __name__ == '__main__':
    unittest.main()
