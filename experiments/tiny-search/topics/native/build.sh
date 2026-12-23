#!/bin/sh
# Run from experiments/tiny-search with a trusted, locally generated Q3 preview.
set -eu
preview=$(realpath "$1")
mkdir -p dist
(cd ../concordance && blood build concordance --release --emit staticlib --rt-prefix spell \
  --emit-header ../tiny-search/dist/spell.h -o ../tiny-search/dist/spell.a)
blood build tiny --release --emit staticlib --emit-header dist/tiny.h -o dist/libtiny.a
pin() { jq -er "$1 | select(test(\"^[0-9a-f]{64}$\"))" "$preview/$2.json"; }
${CXX:-c++} -std=c++20 -Os -Wall -Wextra -Werror -Idist \
  -DRELEASE_ID="\"$(pin .stream releases)\"" \
  -DVOCAB_ID="\"$(pin .model.vocabulary.hash topics)\"" \
  -DWEIGHTS_ID="\"$(pin .model.weights.hash topics)\"" \
  topics/native/search.cpp dist/libtiny.a dist/spell.a -lcrypto -lzip -lz -s -o dist/bsb-search
