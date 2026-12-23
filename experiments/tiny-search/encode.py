"""Rebuild the original MiniLM int8 verse baseline, with length-bucketed batches."""
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path(sys.argv[1])
_, text = json.loads((root / 'verses.json').read_text())
tokenizer = Tokenizer.from_file(str(root / 'tokenizer.json'))
tokenizer.enable_padding()
tokenizer.enable_truncation(max_length=256)
options = ort.SessionOptions()
options.intra_op_num_threads = 3
model = ort.InferenceSession(str(root / 'model_quantized.onnx'), options)
vectors = np.empty((len(text), 384), dtype=np.int8)
order = sorted(range(len(text)), key=lambda i: len(text[i]))
for j in range(0, len(text), 48):
    rows = order[j:j + 48]
    batch = tokenizer.encode_batch([text[i] for i in rows])
    mask = np.array([x.attention_mask for x in batch], dtype=np.int64)
    hidden = model.run(None, {
        'input_ids': np.array([x.ids for x in batch], dtype=np.int64),
        'attention_mask': mask,
        'token_type_ids': np.zeros_like(mask),
    })[0]
    pooled = (hidden * mask[:, :, None]).sum(axis=1).astype('f')
    vectors[rows] = np.rint((pooled / np.linalg.norm(pooled, axis=1, keepdims=True)) * 127)
vectors.tofile(root / 'verses.i8')
