#!/usr/bin/env python3
"""WSL/Linux: inspect or restart only this workspace's node0. Never deletes data."""
import argparse
import os
from pathlib import Path
import select
import signal
import subprocess
import sys


def identity(pid):
    proc = Path('/proc') / str(pid)
    # The start time prevents selecting a reused PID between inspection/open.
    start = (proc / 'stat').read_text().rsplit(')', 1)[1].split()[19]
    return (proc / 'cwd').resolve(strict=True), (proc / 'exe').resolve(strict=True), start


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--restart', action='store_true', help='Restart verified node0, escalating only if TERM times out')
    args = parser.parse_args()
    node = (Path(__file__).resolve().parent / 'runtime/nodes/127.0.0.1/node0').resolve(strict=True)
    executable = (node.parent / 'fisco-bcos').resolve(strict=True)
    if sys.platform != 'linux' or not Path('/proc').is_dir():
        raise SystemExit('Run this helper inside Ubuntu/WSL, not Windows Python.')
    found = []
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit():
            continue
        try:
            info = identity(int(proc.name))
            if info[:2] == (node, executable):
                found.append((int(proc.name), info))
        except (OSError, ValueError, IndexError):
            continue
    if len(found) > 1:
        raise SystemExit('Multiple matching node0 processes; no signal sent.')
    if found:
        pid, expected = found[0]
        print(f'Verified node0 PID {pid}; cwd={node}', flush=True)
        if not args.restart:
            print('Inspection only. Use --restart to recover this node.')
            return
        if not hasattr(os, 'pidfd_open') or not hasattr(signal, 'pidfd_send_signal'):
            raise SystemExit('pidfd support is required; no signal sent.')
        fd = os.pidfd_open(pid)
        try:
            if identity(pid) != expected:
                raise SystemExit('Process identity changed; no signal sent.')
            signal.pidfd_send_signal(fd, signal.SIGTERM)
            if not select.select([fd], [], [], 3)[0]:
                print(f'node0 PID {pid} did not stop after TERM; force-stopping this verified process only.', flush=True)
                signal.pidfd_send_signal(fd, signal.SIGKILL)
                if not select.select([fd], [], [], 5)[0]:
                    raise SystemExit('node0 did not exit; no replacement process started.')
        finally:
            os.close(fd)
    elif not args.restart:
        print('node0 is not running; no action taken.')
        return
    print('Starting node0 with its existing data.', flush=True)
    subprocess.run(['bash', str(node / 'start.sh')], cwd=node, check=True)


if __name__ == '__main__':
    main()
