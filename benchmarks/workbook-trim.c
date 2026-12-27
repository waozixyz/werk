// Linux test probe. Observe only the renderer's own glibc idle trims.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <malloc.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

struct sample {
    size_t used, free_bytes, mapped;
    long private_kib, swap_kib;
};

static long field(const char *text, const char *name) {
    const char *start = strstr(text, name);
    return start ? strtol(start + strlen(name), NULL, 10) : -1;
}

static struct sample measure(void) {
    struct mallinfo2 heap = mallinfo2();
    char data[4096];
    int fd = open("/proc/self/smaps_rollup", O_RDONLY | O_CLOEXEC);
    ssize_t count = read(fd, data, sizeof(data) - 1);
    close(fd);
    if (count < 1) {
        _exit(121);
    }
    data[count] = '\0';
    long clean = field(data, "Private_Clean:");
    long dirty = field(data, "Private_Dirty:");
    long swap = field(data, "SwapPss:");
    if (clean < 0 || dirty < 0 || swap < 0) {
        _exit(122);
    }
    return (struct sample){heap.uordblks, heap.fordblks, heap.hblkhd, clean + dirty, swap};
}

int malloc_trim(size_t pad) {
    int saved = errno;
    int (*trim)(size_t) = dlsym(RTLD_NEXT, "malloc_trim");
    if (!trim) {
        _exit(123);
    }
    const char *path = getenv("WORKBOOK_TRIM_LOG");
    const char *target = getenv("WORKBOOK_TRIM_TARGET");
    if (!path || !target || strcmp(program_invocation_short_name, target) != 0) {
        errno = saved;
        return trim(pad);
    }
    struct sample a = measure();
    errno = saved;
    int result = trim(pad);
    saved = errno;
    struct sample b = measure();
    char row[512];
    int n = snprintf(row, sizeof(row), "%ld %d %zu %zu %zu %ld %ld %zu %zu %zu %ld %ld\n",
                     (long)getpid(), result, a.used, a.free_bytes, a.mapped, a.private_kib,
                     a.swap_kib, b.used, b.free_bytes, b.mapped, b.private_kib, b.swap_kib);
    int fd = open(path, O_WRONLY | O_APPEND | O_CLOEXEC | O_NOFOLLOW);
    if (n <= 0 || (size_t)n >= sizeof(row) || write(fd, row, (size_t)n) != n) {
        _exit(124);
    }
    close(fd);
    errno = saved;
    return result;
}
