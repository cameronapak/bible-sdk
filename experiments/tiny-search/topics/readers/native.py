"""Transport only. The native executable reads raw bytes from stdin."""
import subprocess
import sys
import zlib
from pathlib import Path

limit = 64 << 20
data = sys.stdin.buffer.read(limit + 1)
if data.startswith(b'\x1f\x8b'):
    if len(data) > 16 << 20:
        sys.exit(2)
    decoder = zlib.decompressobj(31)
    try:
        data = decoder.decompress(data, limit + 1)
    except zlib.error:
        sys.exit(2)
    if not decoder.eof or decoder.unused_data:
        sys.exit(2)
if len(data) > limit:
    sys.exit(2)
reader = Path(__file__).resolve().parent / '.blood' / 'portable'
sys.exit(subprocess.run([reader, *sys.argv[1:]], input=data).returncode)
