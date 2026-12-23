"""Turn a trusted, validated pchapter export into independently readable ZIP entries."""
import gzip
import json
from itertools import groupby
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


def pack(path, width):
    target = path.with_suffix('').with_suffix(f'.{width}.zip')
    with gzip.open(path, 'rt', encoding='utf8') as source, ZipFile(target, 'w') as archive:
        header, rights = json.loads(next(source)), next(source)
        if header[:2] != ['pchapter', 1]:
            raise ValueError('Expected a rich chapter export')
        for _ in range(header[8]):
            tag, code, name, total = json.loads(next(source))
            chapters = (next(source) for _ in range(total))
            for group, rows in groupby(chapters, lambda row: (json.loads(row)[1] - 1) // width):
                block = list(rows)
                records = [header[:7] + ['fragment', 1, len(block)], ['book', code, name, len(block)]]
                h, b = (json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n' for row in records)
                data = (h + rights + b + ''.join(block)).encode()
                if len(data) > 1 << 20:
                    raise ValueError('Reduce the number of chapters per entry')
                archive.writestr(ZipInfo(f'{width}/{code}.{group + 1}'), data, ZIP_DEFLATED, 9)
        if source.read(1):
            raise ValueError('Unexpected trailing records')
    return target


if __name__ == '__main__':
    for filename in sys.argv[1:]:
        for size in (1, 4, 16, 9999):
            print(pack(Path(filename), size))
