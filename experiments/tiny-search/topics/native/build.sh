#!/bin/sh
# Run from experiments/tiny-search with a trusted, locally generated Q3 preview.
set -eu
preview=$(realpath "$1")
pin() { jq -er "$1 | select(test(\"^[0-9a-f]{64}$\"))" "$preview/$2.json"; }
release=$(pin .stream.hash releases)
reader=$(pin .stream.reader releases)
workbook=$(pin .sha256 topics)
vocab=$(pin .model.vocabulary.hash topics)
weights=$(pin .model.weights.hash topics)
if [ "$(printf '%s,%s,%s' "$workbook" "$weights" "$vocab" | sha256sum | cut -d' ' -f1)" != "$reader" ]; then
  echo 'The ZIP needs its matching workbook, weights and vocabulary.' >&2
  exit 1
fi
mkdir -p dist
(cd ../concordance && blood build concordance --release --emit staticlib --rt-prefix spell \
  --emit-header ../tiny-search/dist/spell.h -o ../tiny-search/dist/spell.a)
blood build tiny --release --emit staticlib --emit-header dist/tiny.h -o dist/libtiny.a
${CXX:-c++} -std=c++20 -Os -Wall -Wextra -Werror -Idist \
  -DRELEASE_ID="\"$release\"" \
  -DVOCAB_ID="\"$vocab\"" \
  -DWEIGHTS_ID="\"$weights\"" \
  topics/native/search.cpp dist/libtiny.a dist/spell.a -lcrypto -lzip -lz -s -o dist/bsb-search
