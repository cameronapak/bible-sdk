"""Call the same search over its native C interface on Linux."""
import ctypes as c
import gzip
import json
import statistics
import sys
import time

with open(sys.argv[1], encoding="utf-8") as source:
    verses = [v["text"].encode() for b in json.load(source)["books"]
              for chapter in b["chapters"] for v in chapter["verses"]]
text = b"\n".join(verses)
hits = (c.c_ubyte * len(verses))()
lib = c.CDLL(".blood/search.so")
search = lib.search_verses
search.argtypes = [c.c_char_p, c.c_size_t] * 2 + [c.POINTER(c.c_ubyte), c.c_size_t]
search.restype = c.c_uint32
terms = [s.encode() for s in ("Jesus", "love", "in the beginning", "faith", "“", "no-such-phrase-xyz")]


def scan(term):
    return search(text, len(text), term, len(term), hits, len(hits))


def pages():
    # Simulate flash pages without splitting a verse across two calls.
    page = bytearray()
    for verse in verses:
        if len(page) + len(verse) + 1 > 4096:
            yield bytes(page)
            page.clear()
        page.extend(verse)
        page.append(10)
    if page:
        yield bytes(page)


lib.blood_thread_enter()
try:
    for term in terms + [b"", b"Jesus wept.", b"God\ncreated"]:
        expected = bytes(bool(term) and term in verse for verse in verses)
        assert scan(term) == sum(expected) and bytes(hits) == expected
        assert lib.blood_last_trap_code() == 0
    flags = (c.c_ubyte * 4096)()
    offset = 0
    term = b"love"
    scan(term)
    for number, page in enumerate(pages(), 1):
        size = page.count(b"\n")
        assert size <= len(page) <= 4096
        count = search(page, len(page), term, len(term), flags, size)
        assert lib.blood_last_trap_code() == 0
        assert flags[:size] == hits[offset:offset + size]
        assert count == sum(flags[:size])
        offset += size
    assert offset == len(verses)
    print(number, "pages matched the full search")
    timings = []
    for _ in range(36):
        start = time.perf_counter()
        for term in terms:
            scan(term)
        timings.append(1000 * (time.perf_counter() - start) / len(terms))
    print("Native median batch ms/query:", statistics.median(timings[5:]))
    with gzip.open(".blood/BSB.offline.json.gz", "rt") as source:
        book = json.load(source)
    words = list(book["postings"])
    dictionary = "\n".join(words).encode()
    scores = (c.c_ubyte * len(words))()
    rank = lib.rank_words
    rank.argtypes = search.argtypes
    rank.restype = None
    for typo, expected in [(b"jesys", 4), (b"jeuss", 3), (b"jsus", 2), (b"jesup", 1)]:
        rank(dictionary, len(dictionary), typo, len(typo), scores, len(scores))
        assert lib.blood_last_trap_code() == 0
        assert scores[words.index("jesus")] == expected
    row = book["refs"].index("JHN.11.35")
    assert book["text"][row] == "Jesus wept."
    print(book["refs"][row], book["text"][row], book["credit"])
finally:
    lib.blood_thread_leave()
