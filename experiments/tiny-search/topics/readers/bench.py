"""Run in the readers directory. Requires Node 26, GNU time and a built Blood CLI."""
from collections import Counter
import gzip
import json
from pathlib import Path
import random
from statistics import median
import subprocess
import time
from zipfile import ZipFile

from pack import pack


def source(path):
    chapters = {}
    with gzip.open(path, 'rt', encoding='utf8') as rows:
        header, rights = json.loads(next(rows)), json.loads(next(rows))
        for row in map(json.loads, rows):
            if row[0] == 'book':
                book = row[1:3]
            else:
                chapters[f'{book[0]}.{row[1]}'] = (book, row[2])
    assert len(chapters) == header[-1]
    return header, rights, chapters


def verify(command, ids, expected, width):
    header, rights, chapters = expected
    blocks = {key: (book[0], (chapter['number'] - 1) // width) for key, (book, chapter) in chapters.items()}
    counts = Counter(blocks.values())
    data = subprocess.check_output([*command, *ids])
    lines = data.split(b'\n')
    assert len(lines) == 4 * len(ids) + 1 and not lines[-1]
    for i, key in enumerate(ids):
        h, r, b, row = map(json.loads, lines[4*i:4*i+4])
        book, chapter = chapters[key]
        count = counts[blocks[key]]
        assert h == header[:7] + ['fragment', 1, count] and r == rights
        assert b == ['book', *book, count] and row == [key, 0, chapter]
    return data


def measure(command, stdin=None):
    start = time.perf_counter_ns()
    result = subprocess.run(['/usr/bin/time', '-f', '%M', *command], input=stdin,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, check=True)
    return (time.perf_counter_ns() - start) / 1e6, int(result.stderr) / 1024


def reject(command, status):
    result = subprocess.run(command, capture_output=True)
    assert result.returncode == status and not result.stdout, (command, result.returncode)


def test_damage(path, width, commands):
    # Break the first entry's payload, leaving the central directory intact.
    with ZipFile(path) as archive:
        first = archive.infolist()[0]
        assert first.filename == f'{width}/GEN.1'
        position = first.header_offset + 30 + len(first.filename) + first.compress_size // 2
    damaged = bytearray(path.read_bytes())
    damaged[position] ^= 255
    bad = path.with_suffix('.bad.zip')
    bad.write_bytes(damaged)
    for cmd in commands:
        reject([*cmd, bad, 'GEN.1'], 2)
        assert subprocess.check_output([*cmd, bad, 'REV.22']) == subprocess.check_output([*cmd, path, 'REV.22'])
        reject([*cmd, path, 'JOL.4'], 1)
    bad.unlink()


def main():
    commands = {'Blood': ['.blood/portable', '--zip'], 'Node': ['node', 'seek.ts']}
    path = Path('.blood/bsb.pchapter.gz')
    expected = source(path)
    ids = list(expected[2])
    random.Random(42).shuffle(ids)
    probes = ids[:128]
    print('layout,reader,bytes,median_entry_bytes,max_inflated_bytes,launch_ms,launch_MiB,batch_ms_per_lookup')
    for name, cmd in [('Blood+Python', ['python3', 'native.py']), ('Node', ['node', 'read.ts'])]:
        samples = [measure([*cmd, 'REV.22'], path.read_bytes()) for _ in range(7)]
        ms, rss = map(median, zip(*samples))
        print(f'gzip,{name},{path.stat().st_size},,,{ms:.2f},{rss:.2f},')
    for width in (1, 4, 16, 9999):
        archive = pack(path, width)
        with ZipFile(archive) as z:
            sizes = [z.getinfo(f'{width}/{ref[:3]}.{(int(ref[4:])-1)//width+1}').compress_size for ref in ids]
            largest = max(entry.file_size for entry in z.infolist())
        test_damage(archive, width, commands.values())
        outputs = [verify([*cmd, archive], ids, expected, width) for cmd in commands.values()]
        assert outputs[0] == outputs[1]
        for name, cmd in commands.items():
            single = [measure([*cmd, archive, 'REV.22']) for _ in range(7)]
            ms, rss = map(median, zip(*single))
            batch = median(measure([*cmd, archive, *probes])[0] for _ in range(5))
            print(f'{width},{name},{archive.stat().st_size},{median(sizes)},{largest},{ms:.2f},{rss:.2f},{batch/len(probes):.3f}')
    joel = Path('.blood/joel.pchapter.gz')
    if joel.exists():
        hebrew = source(joel)
        for width in (1, 4, 16, 9999):
            archive = pack(joel, width)
            for cmd in commands.values():
                verify([*cmd, archive], list(hebrew[2]), hebrew, width)
                reject([*cmd, archive, 'JOL.5'], 1)


if __name__ == '__main__':
    main()
