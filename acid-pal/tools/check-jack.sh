#!/usr/bin/env bash
# Run from the package root on Linux with JACK2. No hardware ports.
# Usage: tools/check-jack.sh [--fitted|--evolution|--midi|--perform|--studio|--chain|--chain-buffered] [frames] [passes | idle]
set -euo pipefail
export ACID_TEST_FITTED=0 ACID_TEST_EVOLUTION=0 ACID_TEST_BUFFERED=0
test_name=jack_audio
if [[ ${1:-} == --chain || ${1:-} == --chain-buffered ]]; then
    test_name=jack_chain
    if [[ $1 == --chain-buffered ]]; then
        export ACID_TEST_BUFFERED=1
    fi
    shift
elif [[ ${1:-} == --studio ]]; then
    test_name=studio
    shift
elif [[ ${1:-} == --perform ]]; then
    test_name=jack_performance
    shift
elif [[ ${1:-} == --midi ]]; then
    test_name=loopback
    shift
elif [[ ${1:-} == --evolution ]]; then
    export ACID_TEST_EVOLUTION=1
    shift
elif [[ ${1:-} == --fitted ]]; then
    export ACID_TEST_FITTED=1
    shift
fi
if (( $# > 2 )); then
    echo "Usage: tools/check-jack.sh [--fitted|--evolution|--midi|--perform|--studio|--chain|--chain-buffered] [frames] [passes | idle]" >&2
    exit 2
fi
frames=${1:-512}
passes=${2:-1}
mode=--no-realtime
if [[ ${ACID_JACK_RT:-0} == 1 ]]; then
    mode=--realtime
fi
case "$frames" in
    64|128|256|512|1024|2048|4096) ;;
    *) echo "Expected a period of 64, 128, 256, 512, 1024, 2048 or 4096" >&2; exit 2 ;;
esac
[[ $passes == idle || $passes =~ ^[1-9][0-9]*$ ]] || { echo "Expected a pass count or idle" >&2; exit 2; }

test_cmd=(cargo test --locked --release --features jack --test "$test_name")
if [[ $test_name == jack_chain ]]; then
    test_cmd=(cargo test --locked --release --features arrangement,jack --test jack_chain)
elif [[ $test_name == studio ]]; then
    if [[ $frames != 256 && $frames != 512 ]]; then
        echo "Studio requires 256 or 512 frames" >&2
        exit 2
    fi
    test_cmd=(cargo test --locked --release --features studio,jack --bin acid-pal-studio paced_studio)
fi
if [[ $passes != idle ]]; then
    "${test_cmd[@]}" --no-run
fi
# Optional Linux diagnostic. Only the private server and the test inherit
# these masks. Never change affinity or priority of an existing process.
server_cmd=(jackd)
if [[ -n ${ACID_JACK_SERVER_CPU:-} ]]; then
    server_cmd=(taskset --cpu-list "$ACID_JACK_SERVER_CPU" jackd)
fi
if [[ -n ${ACID_JACK_CLIENT_CPU:-} ]]; then
    test_cmd=(taskset --cpu-list "$ACID_JACK_CLIENT_CPU" "${test_cmd[@]}")
fi
echo "CPU affinity requested for server ${ACID_JACK_SERVER_CPU:-default}, client ${ACID_JACK_CLIENT_CPU:-default}"
export JACK_DEFAULT_SERVER="acid-pal-test-$$"
export ACID_TEST_PERIOD="$frames"
log=$(mktemp)
server=
cleanup() {
    if [[ -n $server ]]; then
        kill -INT "$server" 2>/dev/null || true
        wait "$server" || true
    fi
    cat "$log" >&2
    rm -f "$log"
}
trap cleanup EXIT
"${server_cmd[@]}" "$mode" --sync --name "$JACK_DEFAULT_SERVER" -d dummy -m -r48000 -p"$frames" >"$log" 2>&1 &
server=$!
sleep 1
kill -0 "$server"
if [[ $mode == --realtime ]] && grep -Eqi 'Cannot use real-time scheduling|AcquireSelfRealTime error' "$log"; then
    echo 'Requested real-time scheduling was denied' >&2
    exit 1
fi

# A failed run stays failed. Collect every requested pass on the same server.
cpu_counters() {
    if [[ -r /sys/fs/cgroup/cpu.stat ]]; then
        awk '/^nr_throttled / {n=$2} /^throttled_usec / {t=$2}
             END {if(n!="" && t!="") print "cgroup_throttle",n,t}' /sys/fs/cgroup/cpu.stat
    fi
}
status=0
if [[ $passes == idle ]]; then
    echo "85 s server-only control at $frames frames"
    sleep 84
else
    for ((i=1; i<=passes; ++i)); do
        echo "Pass $i / $passes at $frames frames"
        cpu_counters
        "${test_cmd[@]}" -- --ignored --nocapture --test-threads=1 || status=1
        cpu_counters
    done
fi
kill -0 "$server"
if grep -Ei 'xrun|process error' "$log" >/dev/null; then
    echo 'JACK reported missed cycles, including setup or between passes' >&2
    status=1
fi
exit "$status"
