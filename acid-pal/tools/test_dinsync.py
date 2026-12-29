"""Local tests for the analysis. No recording or audio device required."""
import unittest

import numpy as np

from dinsync import RATE, features, metrics, settings


class Calibration(unittest.TestCase):
    def test_one_dial_per_file(self):
        self.assertEqual(settings("A", 1, 3), (790, 0., 0., 72, 0.))
        for dial in range(1, 6):
            self.assertEqual(settings("C", dial, 2), (350, .5, .5, 240, .5))
        self.assertEqual(settings("E", 5, 1), (1300, 1., 1., 1000, .25))

    def test_gain_is_removed_only_from_shape(self):
        t = np.arange(round(1.2 * RATE)) / RATE
        x = np.sin(2 * np.pi * 65.6 * t)
        a, b = features(x), features(2 * x)
        np.testing.assert_allclose(a[:, 1:], b[:, 1:])
        np.testing.assert_allclose(b[:, 0] - a[:, 0], 20 * np.log10(2.))
        self.assertTrue(np.all(a[:, 2] > -1.))

    def test_resonance_shape_and_accent_peak_are_separate(self):
        data = np.ones((2, 5, 5, 4, 2, 2, 8, 10))
        data[1, :, 1, 1:, :, 0, :, 2:] += 3.
        data[1, :, :, :, 0, 1, :4, 1] *= 2.
        data[1, :, :, :, 0, 1, 4:, 1] *= 8.
        row = metrics(data, [2])
        self.assertEqual(row["resonance_bands_db"], 3.)
        self.assertEqual(row["accented_bands_db"], 0.)
        self.assertEqual(row["accent_peak_octaves"], 1.)
        self.assertEqual(row["peak_octaves"], 0.)

    def test_paired_level_changes_and_peak_subset(self):
        data = np.zeros((2, 5, 5, 4, 2, 2, 8, 10))
        data[..., 1] = 250.
        data[1, ..., 0] += 7.  # unknown gain on the synthesis
        data[1, :, 1, 1:, :, :, :, 0] -= 3.  # upper resonance settings
        data[1, :, :, :, :, 1, :4, 0] += 2.  # accents only
        data[1, ..., 1] *= 2.
        data[1, ..., 2:] = -5.
        row = metrics(data, [2])
        self.assertEqual(row["accent_db"], 2.)
        self.assertEqual(row["resonance_db"], 3.)
        self.assertEqual(row["band_db"], 5.)
        self.assertEqual(row["peak_octaves"], 1.)
        self.assertEqual(row["accent_peak_octaves"], 1.)
        self.assertEqual(row["resonance_bands_db"], 0.)
        self.assertEqual(row["accented_bands_db"], 5.)
        self.assertEqual(row["peak_notes"], 2)
        self.assertEqual(metrics(data, list(range(5)))["peak_notes"], 42)
        self.assertEqual(metrics(data[:, [0, 1, 3, 4]], list(range(4)), "ABDE")["peak_notes"], 40)


if __name__ == "__main__":
    unittest.main()
