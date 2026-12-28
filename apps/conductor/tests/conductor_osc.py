"""Send control packets into the real local bridge on temporary ports."""
from contextlib import contextmanager
from pathlib import Path
import re
import struct
import subprocess

root = Path(__file__).resolve().parents[1]


@contextmanager
def bridge(trace=False, longplay=False):
    command = ['node', 'tools/port-osc.mjs', *(['--longplay'] if longplay else ['--trace'] if trace else []), '--http', '0', '--udp', '0']
    proc = subprocess.Popen(command, cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        banner = proc.stdout.readline()
        address = re.search(r'http://127\.0\.0\.1:[0-9]+/', banner)
        assert address, banner
        yield address.group()
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
                raise
        proc.stdout.close()


def message(path, value):
    address = path.encode('ascii') + b'\0'
    address += bytes(-len(address) % 4)
    if isinstance(value, bool):
        return address + (b',T\0\0' if value else b',F\0\0')
    if isinstance(value, int):
        return address + b',i\0\0' + struct.pack('>i', value)
    return address + b',f\0\0' + struct.pack('>f', value)


def bundle(*items):
    return b'#bundle\0' + struct.pack('>Q', 1) + b''.join(
        struct.pack('>I', len(item)) + item for item in items)


