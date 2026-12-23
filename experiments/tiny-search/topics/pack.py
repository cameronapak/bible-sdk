"""Pack English Potion base-8M for the Berean general-topic collection."""
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from safetensors.numpy import load_file
from wordfreq import top_n_list

from berean import extract

source, workbook, output = map(Path, sys.argv[1:])
tokens = json.loads((source / 'tokenizer.json').read_text())['model']['vocab']
vocab = {word: i for word, i in tokens.items() if re.fullmatch(r'(?:##)?[a-z0-9]+', word)}


def pieces(word):
    result = []
    while word:
        prefix = '##' if result else ''
        for end in range(len(word), 0, -1):
            token = prefix + word[:end]
            if token in vocab:
                result.append(token)
                word = word[end:]
                break
        else:
            return []
    return result


# Prefer common whole words. Keep every available title token, including names.
cased = set((source / 'vocab.txt').read_text().splitlines())
common = [w for w in top_n_list('en', 200000) if w in vocab and re.fullmatch('[a-z0-9]+', w)
          and not w.isdigit() and (w in cased or w.capitalize() not in cased)]
keep = set(common[:8500])
with ZipFile(workbook) as book:
    for title, _ in extract(book):
        for word in re.findall('[a-z0-9]+', title.lower()):
            keep.update(pieces(word))
words = sorted(keep)

# Project onto the first 64 uncentered principal axes, then quantize each row.
table = load_file(source / 'model.safetensors')['embeddings'].astype('f8')
_, _, axes = np.linalg.svd(table[list(vocab.values())], full_matrices=False)
vectors = table[[vocab[w] for w in words]] @ axes[:64].T
peak = np.abs(vectors).max(axis=1, keepdims=True)
scales = np.rint(255 * peak / peak.max()).astype('u1')
values = (3 + np.rint(3 * vectors / np.maximum(peak, 1e-12))).astype('u1')
bits = np.unpackbits(values.reshape(-1, 1), axis=1)[:, -3:]
output.mkdir(parents=True, exist_ok=True)
(output / 'words.txt').write_text('\n'.join(words))
(output / 'ship.bin').write_bytes(scales.tobytes() + np.packbits(bits).tobytes())
