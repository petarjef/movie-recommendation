"""Finds the trailers that were deleted from YouTube or made private and saves them in dead_trailers.json.

Usage:  python check_trailers.py
Then run model.py, which skips them and takes the next trailer of the same movie.
"""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

from model import DEAD_TRAILERS, FOLDER, load, pick_trailer

THREADS = 8


def is_dead(key):
    url = f"https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v={key}"
    for attempt in range(5):
        try:
            with urlopen(url, timeout=15):
                return False
        except HTTPError as e:
            if e.code in (400, 403, 404):  # doesn't exist, private, deleted
                return True
            if e.code == 401:  # it only can't be shown on other sites, the link works
                return False
        except (URLError, HTTPException, TimeoutError, ConnectionError):
            pass
        time.sleep(2**attempt)
    raise SystemExit("YouTube is not responding. Try again later.")


def find_dead(movies, is_dead=is_dead):
    """Checks the trailer of every movie, and the next one whenever the first is dead."""
    checked, dead = set(), set()
    with ThreadPoolExecutor(THREADS) as pool:
        while True:
            picked = {pick_trailer(m.get("trailers") or [], dead) for m in movies}
            keys = sorted(picked - checked - {None})
            if not keys:
                return dead
            print(f"Checking {len(keys)} trailers...")
            dead.update(key for key, gone in zip(keys, pool.map(is_dead, keys)) if gone)
            checked.update(keys)


def main():
    movies = load(FOLDER / "movies.json.gz")
    dead = find_dead(movies)
    DEAD_TRAILERS.write_text(json.dumps(sorted(dead), indent=0) + "\n", encoding="utf-8", newline="\n")
    print(f"Dead trailers written to {DEAD_TRAILERS.name}: {len(dead)}")


if __name__ == "__main__":
    main()
