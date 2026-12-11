"""Counts what copies of the first-end triangle cover of each smooth line, and what is left.

    python3 copies.py SMOOTH SECOND GUARD COPY...

All are wide-line's output: the smooth lines, the quad's second triangle, the first triangle
moved two pixels across the line, and the first triangle moved 0, 1/8, 2/8 ... pixels across.
Prints, for 1, 2, 4 ... of the copies spread evenly: the smooth line's pixels they cover, any
whose position differs, the pixels left to the second triangle and how many of those differ,
and the same for the pixels that an alpha of 894 does not saturate.
"""

import sys


def load(path):
    pixels = {}
    for row in open(path):
        index, x, y, coverage, wx, wy = row.split()
        pixels[(int(index), int(x), int(y))] = (coverage, wx, wy)
    return pixels


if __name__ == "__main__":
    smooth, second, guard = (load(path) for path in sys.argv[1:4])
    copies = [load(path) for path in sys.argv[4:]]
    unsaturated = {key for key, value in smooth.items() if float.fromhex(value[0]) * 894 < 1}
    print(f"{len(smooth)} smooth-line pixels, {len(unsaturated)} unsaturated at an alpha of 894")
    outside = set()
    for copy in copies:
        outside |= copy.keys() - smooth.keys()
    print(
        f"{len(outside)} copy pixels outside the smooth lines, "
        f"{len(outside - guard.keys())} of them not under the guard"
    )
    step = len(copies)
    while step >= 1:
        used = copies[::step]
        covered = set()
        wrong = 0
        for copy in used:
            for key, value in copy.items():
                if key in smooth:
                    covered.add(key)
                    wrong += value[1:] != smooth[key][1:]
        left = [key for key in smooth if key not in covered]
        differing = [key for key in left if key in second and second[key][1:] != smooth[key][1:]]
        uncovered = [key for key in left if key not in second]
        print(
            f"{len(used)} copies: cover {len(covered)}, {wrong} wrong; "
            f"{len(left)} left to the second triangle, {len(differing)} differing, "
            f"{len(uncovered)} it does not cover; unsaturated left {len(unsaturated & set(left))}, "
            f"differing {len(unsaturated & set(differing))}"
        )
        step //= 2
