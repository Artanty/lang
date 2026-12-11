#!/usr/bin/env python3
"""Segmented downloader for throttled CDNs (argos-net.com on this network).

Every connection gets a ~19 KB fast burst, then trickles at ~300 B/s.
This downloader pulls the file in 16 KB ranges over many short-lived
connections in parallel. Range support required (206).
"""
import concurrent.futures as cf
import json
import os
import sys
import time

import requests

CHUNK = 16384
WORKERS = 32
ATTEMPTS = 8


def fetch_range(url, start, end, timeout=6, attempts=ATTEMPTS):
    for attempt in range(attempts):
        try:
            r = requests.Session().get(
                url, headers={"Range": f"bytes={start}-{end}"}, timeout=timeout
            )
            if r.status_code == 206 and len(r.content) == end - start + 1:
                return r.content
        except requests.RequestException:
            pass
        time.sleep(min(2.0, 0.2 * (attempt + 1)))
    return None


def main(url, out):
    head = requests.get(url, headers={"Range": "bytes=0-0"}, timeout=10)
    if head.status_code != 206:
        raise SystemExit(f"no range support: HTTP {head.status_code}")
    total = int(head.headers["Content-Range"].split("/")[-1])
    print(f"total {total} bytes -> {out}")

    sidecar = out + ".chunks"
    done_set = set()
    if os.path.exists(sidecar) and os.path.getsize(out) == total:
        done_set = set(json.load(open(sidecar)))
        print(f"resuming: {len(done_set)} chunks already done")

    ranges = [
        (pos, min(pos + CHUNK, total) - 1)
        for pos in range(0, total, CHUNK)
        if pos not in done_set
    ]
    fd = os.open(out, os.O_CREAT | os.O_WRONLY, 0o644)
    os.ftruncate(fd, total)
    done = len(done_set) * CHUNK
    started = time.monotonic()
    lock = __import__("threading").Lock()
    with cf.ThreadPoolExecutor(WORKERS) as pool:
        futures = {
            pool.submit(fetch_range, url, s, e): (s, e) for s, e in ranges
        }
        failed = []
        for fut in cf.as_completed(futures):
            s, e = futures[fut]
            data = fut.result()
            if data is None:
                failed.append((s, e))
                continue
            os.pwrite(fd, data, s)
            with lock:
                done_set.add(s)
                done += len(data)
                if done % (CHUNK * 200) < CHUNK:
                    pct = 100 * done // total
                    rate = done / max(0.1, time.monotonic() - started)
                    print(f"{pct}%  {rate/1024:.0f} KB/s", flush=True)
                    json.dump(sorted(done_set), open(sidecar, "w"))
        # patient serial pass for chunks the parallel burst couldn't get
        if failed:
            print(f"serial retry for {len(failed)} chunk(s)", flush=True)
            for s, e in failed:
                data = fetch_range(url, s, e, timeout=30, attempts=12)
                if data is None:
                    os.close(fd)
                    raise SystemExit(f"range {s}-{e} unrecoverable")
                os.pwrite(fd, data, s)
                done_set.add(s)
    json.dump(sorted(done_set), open(sidecar, "w"))
    os.close(fd)
    size = os.path.getsize(out)
    print(f"done: {size} bytes, {len(done_set)} chunks in {time.monotonic()-started:.0f}s")
    if size != total:
        raise SystemExit("size mismatch!")
    os.remove(sidecar)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
