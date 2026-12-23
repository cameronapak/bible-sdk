#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <zip.h>

// One read-only archive per CLI process. No extraction to the filesystem.
static zip_t *archive;

uint64_t archive_open(const char *path, size_t length) {
    char *filename = strndup(path, length);
    if (!filename) return 0;
    archive = zip_open(filename, ZIP_RDONLY | ZIP_CHECKCONS, NULL);
    free(filename);
    if (!archive) return 0;
    const char *first = zip_get_name(archive, 0, 0);
    if (!first) return 0;
    char *end;
    unsigned long width = strtoul(first, &end, 10);
    return *end == '/' ? width : 0;
}

void archive_close(void) {
    if (archive) zip_discard(archive);
    archive = NULL;
}

int64_t archive_size(const char *name, size_t length) {
    char key[32] = {0};
    if (length >= sizeof key) return -1;
    memcpy(key, name, length);
    zip_int64_t index = zip_name_locate(archive, key, 0);
    if (index < 0) return zip_error_code_zip(zip_get_error(archive)) == ZIP_ER_NOENT ? 0 : -1;
    zip_stat_t info;
    if (zip_stat_index(archive, index, 0, &info) || !info.size || info.size > INT64_MAX) return -1;
    return (int64_t)info.size;
}

int64_t archive_read(const char *name, size_t length, void *out, size_t capacity) {
    char key[32] = {0};
    if (length >= sizeof key) return -1;
    memcpy(key, name, length);
    zip_file_t *file = zip_fopen(archive, key, 0);
    if (!file) return -1;
    zip_int64_t n = zip_fread(file, out, capacity);
    char extra;
    int ok = n == (zip_int64_t)capacity && zip_fread(file, &extra, 1) == 0;
    return zip_fclose(file) == 0 && ok ? n : -1;
}
