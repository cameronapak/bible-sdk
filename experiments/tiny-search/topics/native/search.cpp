// Linux CLI host for the native Blood kernels. Trust only the three assets
// pinned at build time. The browser uses the same ZIP and gzipped Q3 files.
#include "spell.h"
#include "tiny.h"
#include <openssl/sha.h>
#define RAPIDJSON_HAS_STDSTRING 1
#include <rapidjson/document.h>
#include <zip.h>
#include <zlib.h>
#include <algorithm>
#include <bit>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iostream>
#include <numeric>
#include <sstream>
#include <unordered_map>
#include <vector>

using namespace std;
using rapidjson::Document;
using Clock = chrono::steady_clock;
static_assert(endian::native == endian::little);

static void check(bool ok) {
    if (!ok) throw runtime_error("Invalid or incompatible BSB release");
}

static string digest(string_view data) {
    unsigned char buffer[32];
    check(SHA256(reinterpret_cast<const unsigned char*>(data.data()), data.size(), buffer));
    return string(reinterpret_cast<char*>(buffer), 32);
}

static string asset(const string& root, const string& id, bool archive) {
    ifstream file(root + "/" + id + (archive ? ".zip" : ".gz"), ios::binary | ios::ate);
    auto size = file.tellg();
    check(size > 0 && size <= 5000000);
    string data(size, 0);
    check(file.seekg(0).read(data.data(), size).good());
    string blocks, hex;
    if (archive) for (size_t i = 0; i < data.size(); i += 262144)
        blocks += digest(string_view(data).substr(i, 262144));
    for (unsigned char b : digest(archive ? blocks : data)) {
        const char* digits = "0123456789abcdef";
        hex += digits[b >> 4];
        hex += digits[b & 15];
    }
    check(hex == id);
    if (archive) return data;
    string result(500000, 0);
    z_stream z{};
    z.next_in = reinterpret_cast<Bytef*>(data.data());
    z.avail_in = data.size();
    z.next_out = reinterpret_cast<Bytef*>(result.data());
    z.avail_out = result.size();
    check(inflateInit2(&z, 31) == Z_OK);
    int rc = inflate(&z, Z_FINISH);
    inflateEnd(&z);
    check(rc == Z_STREAM_END);
    result.resize(z.total_out);
    return result;
}

template<class T> static vector<T> entry(zip_t* zip, const string& name) {
    zip_stat_t info;
    check(zip_stat(zip, name.c_str(), 0, &info) == 0 && info.size <= 2000000 && info.size % sizeof(T) == 0);
    vector<T> out(info.size / sizeof(T));
    auto f = zip_fopen(zip, name.c_str(), 0);
    check(f != nullptr);
    auto n = zip_fread(f, out.data(), info.size);
    check(zip_fclose(f) == 0 && n == int64_t(info.size));
    return out;
}

struct Range { unsigned start, end; };

struct Search {
    string bytes, dictionary;
    zip_t* zip;
    vector<char> json;
    Document meta;
    vector<uint16_t> tokens;
    vector<uint32_t> starts{0};
    vector<vector<uint16_t>> rows;
    vector<double> idf;
    unordered_map<string_view, uint16_t> ids;
    unordered_map<string, unsigned> vocab;
    vector<int8_t> vectors;
    vector<uint8_t> table;

    explicit Search(const string& root) : bytes(asset(root, RELEASE_ID, true)) {
        auto src = zip_source_buffer_create(bytes.data(), bytes.size(), 0, nullptr);
        check(src != nullptr);
        zip = zip_open_from_source(src, ZIP_RDONLY | ZIP_CHECKCONS, nullptr);
        check(zip != nullptr);
        json = entry<char>(zip, "search.json");
        json.push_back(0);
        meta.ParseInsitu(json.data());
        check(!meta.HasParseError() && meta["format"] == 2 && meta["model"] == WEIGHTS_ID);
        for (auto& word : meta["dictionary"].GetArray()) {
            ids.emplace(word.GetString(), ids.size() + 1);
            dictionary += word.GetString();
            dictionary += '\n';
        }
        tokens = entry<uint16_t>(zip, "tokens.u16");
        rows.resize(ids.size() + 1);
        for (size_t i = 0; i < tokens.size(); i++) {
            auto id = tokens[i];
            if (!id) { starts.push_back(i + 1); continue; }
            auto& list = rows.at(id);
            if (list.empty() || list.back() != starts.size() - 1) list.push_back(starts.size() - 1);
        }
        check(starts.size() == meta["refs"].Size() + 1 && starts.back() == tokens.size());
        for (auto& list : rows) idf.push_back(log(starts.size() / (list.size() + .5)));
        vectors = entry<int8_t>(zip, "titles.i8");
        check(vectors.size() == 64 * meta["titles"].Size());
        istringstream words(asset(root, VOCAB_ID, false));
        for (string s; getline(words, s);) vocab.emplace(s, vocab.size());
        auto packed = asset(root, WEIGHTS_ID, false);
        check(packed.size() == vocab.size() * 25);
        auto p = reinterpret_cast<const uint8_t*>(packed.data()) + vocab.size();
        table.reserve(vocab.size() * 33);
        for (size_t i = 0; i < vocab.size(); i++) {
            table.push_back(packed[i]);
            for (int j = 0; j < 8; j++, p += 3) {
                int block = p[0] << 16 | p[1] << 8 | p[2];
                for (int shift = 18; shift >= 0; shift -= 6) {
                    int pair = block >> shift;
                    table.push_back(((pair >> 3 & 7) + 5) | (((pair & 7) + 5) << 4));
                }
            }
        }
    }
    ~Search() { zip_discard(zip); }

    vector<Range> topics(const vector<string>& words, bool preview) {
        vector<uint32_t> pieces;
        for (auto& word : words) {
            auto before = pieces.size();
            for (size_t i = 0; i < word.size();) {
                size_t j = word.size();
                while (j > i) {
                    auto it = vocab.find((i ? "##" : "") + word.substr(i, j - i));
                    if (it != vocab.end()) { pieces.push_back(it->second); break; }
                    j--;
                }
                if (i == j) { pieces.resize(before); break; }
                i = j;
            }
        }
        if (pieces.empty()) return {};
        int32_t pooled[64];
        check(pool(table.data(), table.size(), pieces.data(), pieces.size(), pooled, 64));
        double norm = sqrt(inner_product(pooled, pooled + 64, pooled, 0., plus<>(), multiplies<double>()));
        if (!norm) return {};
        int8_t q[64];
        for (int i = 0; i < 64; i++) q[i] = floor(127. * pooled[i] / norm + .5);
        vector<int32_t> scores(vectors.size() / 64);
        check(dot(vectors.data(), vectors.size(), q, 64, scores.data(), scores.size()));
        vector<unsigned> best;
        int lead = 0;
        for (unsigned i = 0; i < 3; i++) {
            auto pos = max_element(scores.begin(), scores.end());
            if (*pos <= .70 * 16129 || (!i && *pos < .78 * 16129)) break;
            if (!i) lead = *pos;
            if (lead < .86 * 16129 || (i == 1 && lead - *pos < .05 * 16129)) preview = false;
            best.push_back(pos - scores.begin());
            cout << "Topic: " << meta["titles"][best.back()]["title"].GetString() << '\n';
            *pos = INT32_MIN;
        }
        if (!preview || best.empty()) return {};
        vector<uint32_t> links;
        vector<double> weight;
        for (unsigned i = 0; i < best.size(); i++) {
            unsigned j = 0;
            for (auto& link : meta["titles"][best[i]]["links"].GetArray()) {
                links.insert(links.end(), {link["start"].GetUint(), link["end"].GetUint(), i});
                weight.push_back(1 / ((1 + i * .45) * (4 + j++)));
            }
        }
        vector<double> votes(weight.size());
        check(merge_links(links.data(), links.size(), votes.data(), votes.size()));
        vector<unsigned> order(weight.size());
        iota(order.begin(), order.end(), 0);
        stable_sort(order.begin(), order.end(), [&](auto a, auto b) {
            return votes[a] == votes[b] ? weight[a] > weight[b] : votes[a] > votes[b];
        });
        vector<Range> result;
        for (auto i : order) {
            Range r{links[i * 3], links[i * 3 + 1]};
            if (none_of(result.begin(), result.end(), [&](auto x) { return r.start <= x.end && x.start <= r.end; })) result.push_back(r);
            if (result.size() == 8) break;
        }
        return result;
    }

    vector<Range> search(string input) {
        for (auto& c : input) c = tolower((unsigned char)c);
        auto colon = input.find(':');
        if (colon != string::npos) {
            auto space = input.rfind(' ', colon);
            if (space == string::npos) return {};
            for (auto& item : meta["names"].GetObject()) {
                string name = item.value.GetString();
                for (auto& c : name) c = tolower((unsigned char)c);
                if (name != input.substr(0, space)) continue;
                string prefix = string(item.name.GetString()) + "." + input.substr(space + 1, colon - space - 1) + ".";
                auto v = input.substr(colon + 1);
                auto dash = v.find('-');
                if (dash == string::npos) dash = v.find("–");
                auto last = dash == string::npos ? v : v.substr(dash + (v[dash] == '-' ? 1 : 3));
                auto refs = meta["refs"].GetArray();
                auto a = find(refs.begin(), refs.end(), prefix + v.substr(0, dash));
                auto b = find(a, refs.end(), prefix + last);
                if (b == refs.end() || b - a > 500) return {};
                return {{unsigned(a - refs.begin()), unsigned(b - refs.begin())}};
            }
            return {};
        }
        for (auto& c : input) if (!isalnum((unsigned char)c)) c = ' ';
        istringstream stream(input);
        vector<string> words;
        vector<uint16_t> terms;
        bool negative = false;
        for (string w; stream >> w;) {
            words.push_back(w);
            terms.push_back(ids.contains(w) ? ids.at(w) : 0);
            static const string negatives = " no not never without cannot aint arent cant couldnt didnt doesnt dont hadnt hasnt havent isnt mustnt neednt shouldnt wasnt werent wont wouldnt ";
            negative |= negatives.find(" " + w + " ") != string::npos ||
                (w == "t" && words.size() > 1 && words[words.size()-2].ends_with('n'));
        }
        if (terms.empty()) return {};
        bool corrected = false;
        if (terms.size() == 1 && !terms[0] && words[0].size() >= 4 && words[0].find_first_of("0123456789") == string::npos) {
            vector<uint8_t> scores(ids.size());
            rank_words((const uint8_t*)dictionary.data(), dictionary.size(), (const uint8_t*)words[0].data(), words[0].size(), scores.data(), scores.size());
            auto best = max_element(scores.begin(), scores.end());
            if (*best) {
                terms[0] = best - scores.begin() + 1;
                cout << "Correction: " << meta["dictionary"][terms[0] - 1].GetString() << '\n';
                corrected = true;
            }
        }
        auto rare = min_element(terms.begin(), terms.end(), [&](auto a, auto b) { return rows[a].size() < rows[b].size(); });
        auto& candidates = rows[*rare];
        uint16_t hits[10];
        unsigned n = candidates.empty() ? 0 : verse_rank(tokens.data(), tokens.size(), starts.data(), starts.size(), idf.data(), idf.size(), terms.data(), terms.size(), candidates.data(), candidates.size(), hits, 10);
        if (!corrected && input.size() >= 3 && !(n >= 16 && terms.size() > 1)) {
            auto suggested = topics(words, !negative && !n);
            if (!n) return suggested;
        }
        vector<Range> result;
        for (unsigned i = 0; i < min(n % 16, 8u); i++) result.push_back({hits[i], hits[i]});
        return result;
    }

    void display(Range range) {
        string first = meta["refs"][range.start].GetString(), last = meta["refs"][range.end].GetString();
        cout << first << (first == last ? "" : "–" + last) << '\n';
        unsigned i = range.start;
        while (i <= range.end) {
            string ref = meta["refs"][i].GetString();
            auto book = ref.substr(0, 3);
            unsigned chapter = stoul(ref.substr(4));
            auto data = entry<char>(zip, "4/" + book + "." + to_string((chapter + 3) / 4));
            istringstream lines(string(data.begin(), data.end()));
            string line;
            for (unsigned j = 0; j < 4 + (chapter - 1) % 4; j++) check(bool(getline(lines, line)));
            Document row;
            row.ParseInsitu(line.data());
            check(!row.HasParseError() && row[1] == chapter);
            auto before = i;
            for (auto& part : row[2]["content"].GetArray()) {
                if (part["type"] != "verse") continue;
                auto number = part["number"].GetUint();
                if (book + "." + to_string(chapter) + "." + to_string(number) != meta["refs"][i].GetString()) continue;
                string lineText;
                for (auto& run : part["content"].GetArray()) {
                    if (!run.IsString() && !run.HasMember("text")) continue;
                    string_view s = run.IsString() ? run.GetString() : run["text"].GetString();
                    while (!s.empty() && isspace((unsigned char)s.front())) s.remove_prefix(1);
                    while (!s.empty() && isspace((unsigned char)s.back())) s.remove_suffix(1);
                    if (s.empty()) continue;
                    bool joined = false;
                    for (auto mark : {"(", "[", "{", "“", "‘", "—"}) joined |= lineText.ends_with(mark);
                    for (auto mark : {",", ".", ";", ":", "!", "?", "…", ")", "]", "}", "”", "’", "—"}) joined |= s.starts_with(mark);
                    if (!lineText.empty() && !joined) lineText += ' ';
                    lineText += s;
                }
                check(!lineText.empty());
                cout << number << ' ' << lineText << '\n';
                if (++i > range.end) break;
            }
            check(i > before);
        }
    }
};

int main(int argc, char** argv) try {
    if (argc < 3) { cerr << "Usage: bsb-search DIRECTORY QUERY [QUERY ...]\n"; return 2; }
    auto start = Clock::now();
    Search engine(argv[1]);
    auto ms = [](auto t) { return chrono::duration<double, milli>(Clock::now() - t).count(); };
    cerr << "open " << ms(start) << '\n';
    for (int i = 2; i < argc; i++) {
        check(string_view(argv[i]).size() <= 256);
        auto t = Clock::now();
        auto results = engine.search(argv[i]);
        double rank = ms(t);
        for (auto r : results) engine.display(r);
        if (results.empty()) cout << "No passage selected.\n";
        cout << "Berean Standard Bible · Public domain · AO Lab · Berean Bible Index\n" << flush;
        cerr << "query " << rank << ' ' << ms(t) << '\n';
    }
} catch (const exception& e) { cerr << e.what() << '\n'; return 2; }
