"""Run in a disposable Linux cgroup v2 VM. Only cgroup setup needs sudo."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

binary, directory = map(Path, sys.argv[1:3])
queries = ['I feel alone', 'John 3:16', 'For God so loved', 'forgivness', 'love your enemies', 'John 5:3–5'] * 2
command = [str(binary), str(directory), *queries]
expected = subprocess.run(command, check=True, capture_output=True).stdout
assert expected.count(b'Berean Standard Bible') == 12 and b'PSA.147.3' in expected
print(json.dumps({'sha256': hashlib.sha256(expected).hexdigest(), 'queries': queries}))

for arg in sys.argv[3:]:
    limit, repeats = map(int, arg.split(':'))
    for run in range(repeats):
        group = Path('/sys/fs/cgroup') / f'bsb-{os.getpid()}-{limit}-{run}'
        subprocess.run(['sudo', 'mkdir', group], check=True)
        try:
            for key, value in [('cpu.max', '50000 100000'), ('memory.swap.max', '0'), ('memory.max', limit << 20)]:
                subprocess.run(['sudo', 'tee', group / key], input=str(value), text=True, check=True, stdout=subprocess.DEVNULL)
            for path in [binary, *directory.glob('*.zip'), *directory.glob('*.gz')]:
                with path.open('rb') as f:
                    os.posix_fadvise(f.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
            result = subprocess.run(['sudo', 'sh', '-ec', 'echo $$ > "$1/cgroup.procs"; shift; exec "$@"',
                                     'bench', group, 'setpriv', f'--reuid={os.getuid()}', f'--regid={os.getgid()}',
                                     '--init-groups', '/usr/bin/time', '-f', 'rss %M', *command], capture_output=True)
            events = dict(line.split() for line in (group / 'memory.events').read_text().splitlines())
            lines = result.stderr.decode().splitlines()
            ok = result.returncode == 0 and result.stdout == expected and events['oom_kill'] == '0'
            print(json.dumps({'limit': limit, 'run': run, 'ok': ok, 'oom': int(events['oom_kill']),
                              'peak': int((group / 'memory.peak').read_text()), 'timings': lines}), flush=True)
            if events['oom_kill'] != '0':
                break
            if not ok:
                raise SystemExit('Native search failed or output differed from the baseline')
        finally:
            subprocess.run(['sudo', 'rmdir', group], check=True)
