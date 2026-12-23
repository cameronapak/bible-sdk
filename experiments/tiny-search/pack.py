"""Build a lowercase English WordPiece table from minishlab/potion-base-2M."""
import json
import re
import sys
from pathlib import Path

import numpy as np
from safetensors.numpy import load_file

source, out = map(Path, sys.argv[1:])
vocab = json.loads((source / 'tokenizer.json').read_text())['model']['vocab']
words = sorted(w for w in vocab if re.fullmatch(r'(?:##)?[a-z0-9]+', w))
weights = load_file(source / 'model.safetensors')['embeddings'][[vocab[w] for w in words]]
assert weights.shape == (len(words), 64) and np.isfinite(weights).all()
# The common scale factor cancels when normalizing pooled vectors.
peak = np.abs(weights).max(axis=1, keepdims=True)
scale = np.rint(255 * peak / peak.max()).astype('u1')
values = (8 + np.rint(7 * weights / np.maximum(peak, 1e-9))).astype('u1')
packed = values[:, ::2] | (values[:, 1::2] << 4)
out.mkdir(exist_ok=True)
(out / 'words.txt').write_text('\n'.join(words))
np.hstack([scale, packed]).tofile(out / 'potion.q4')
