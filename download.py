"""Downloads 10,000 movies from TMDB. Needs only Python, no extra packages.

Usage:  python download.py
If you stop it, run it again and it continues where it left off.
"""
import gzip
import json
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = "https://api.themoviedb.org/3"
PAGES = 500  # 20 movies per page; TMDB doesn't serve more than 500 pages
THREADS = 8
FOLDER = Path(__file__).resolve().parent
CACHE = FOLDER / "movies_cache.jsonl"
OUTPUT = FOLDER / "movies.json.gz"


def fetch(path, key, params=None):
    """Returns the JSON response, or None if the movie doesn't exist."""
    params = dict(params or {})
    headers = {"Accept": "application/json", "User-Agent": "movie-recommendation"}
    if len(key) > 40:  # "Read Access Token"
        headers["Authorization"] = f"Bearer {key}"
    else:  # "API Key"
        params["api_key"] = key
    url = f"{BASE}{path}?{urlencode(params)}"

    for attempt in range(6):
        try:
            with urlopen(Request(url, headers=headers), timeout=30) as response:
                return json.load(response)
        except HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 401:
                raise SystemExit("TMDB doesn't accept the key. Check that you copied all of it.")
            if e.code != 429 and e.code < 500:
                raise
            time.sleep(float(e.headers.get("Retry-After") or 2**attempt))
        except (URLError, HTTPException, TimeoutError, ConnectionError):
            time.sleep(2**attempt)
    raise RuntimeError(f"TMDB is not responding: {path}")


def list_trailers(videos):
    """Keeps all trailers and teasers from YouTube. model.py picks the one for the site."""
    return [
        {
            "key": v["key"],
            "name": v.get("name") or "",
            "type": v["type"],
            "official": bool(v.get("official")),
            "published": v.get("published_at") or "",
        }
        for v in videos
        if v.get("type") in ("Trailer", "Teaser") and v.get("site") == "YouTube" and v.get("key")
    ]


def extract_movie(d):
    """Keeps only the parts of the TMDB response that the model and the site need."""
    credits = d.get("credits") or {}
    date = d.get("release_date") or ""
    return {
        "id": d["id"],
        "title": d.get("title") or "",
        "original": d.get("original_title") or "",
        "year": int(date[:4]) if date[:4].isdigit() else None,
        "rating": d.get("vote_average") or 0,
        "votes": d.get("vote_count") or 0,
        "poster": d.get("poster_path"),
        "plot": d.get("overview") or "",
        "genres": [g["name"] for g in d.get("genres") or []],
        "keywords": [k["name"] for k in (d.get("keywords") or {}).get("keywords", [])],
        "directors": [c["name"] for c in credits.get("crew", []) if c.get("job") == "Director"],
        "actors": [c["name"] for c in credits.get("cast", [])[:5]],
        "series": (d.get("belongs_to_collection") or {}).get("name"),
        "trailers": list_trailers((d.get("videos") or {}).get("results", [])),
    }


def load_cache(path):
    movies = {}
    if Path(path).exists():
        for line in Path(path).read_text(encoding="utf-8").split("\n"):
            try:
                movie = json.loads(line)
                movies[movie["id"]] = movie
            except (json.JSONDecodeError, KeyError):
                continue  # an empty or half-written line
    return movies


def download_movie(movie_id, key):
    try:
        d = fetch(f"/movie/{movie_id}", key, {"append_to_response": "credits,keywords,videos", "language": "en-US"})
        if not d:
            return None
        movie = extract_movie(d)
        language = d.get("original_language") or "en"
        if language != "en" and not any(t["type"] == "Trailer" for t in movie["trailers"]):
            # the first answer has only the English ones
            videos = fetch(f"/movie/{movie_id}/videos", key, {"language": language})
            movie["trailers"] += list_trailers((videos or {}).get("results", []))
        return movie
    except (RuntimeError, HTTPError, json.JSONDecodeError):
        return None


def to_download(ids, done):
    """The movies that aren't saved yet, or were saved before the list of trailers was added."""
    return [i for i in ids if "trailers" not in done.get(i, {})]


def list_ids(key):
    def page(number):
        response = fetch(
            "/discover/movie",
            key,
            {"sort_by": "vote_count.desc", "include_adult": "false", "language": "en-US", "page": number},
        )
        return [m["id"] for m in (response or {}).get("results", [])]

    ids = page(1)  # one page first, so a bad key stops right away
    with ThreadPoolExecutor(THREADS) as pool:
        for result in pool.map(page, range(2, PAGES + 1)):
            ids += result
    return list(dict.fromkeys(ids))


def main():
    key = input("Paste your TMDB key and press Enter: ").strip()
    if not key:
        raise SystemExit("You didn't enter a key.")

    print("Getting the list of movies...")
    ids = list_ids(key)
    done = load_cache(CACHE)
    remaining = to_download(ids, done)
    print(f"Movies: {len(ids)}, still to download: {len(remaining)}.")

    # if the last run stopped in the middle of a line, the next write starts on a new one
    if CACHE.exists() and CACHE.stat().st_size and not CACHE.read_bytes().endswith(b"\n"):
        with open(CACHE, "a", encoding="utf-8") as f:
            f.write("\n")

    pool = ThreadPoolExecutor(THREADS)
    try:
        with open(CACHE, "a", encoding="utf-8") as cache:
            jobs = [pool.submit(download_movie, i, key) for i in remaining]
            for n, job in enumerate(as_completed(jobs), 1):
                movie = job.result()
                if movie:
                    done[movie["id"]] = movie
                    cache.write(json.dumps(movie, ensure_ascii=False) + "\n")
                if n % 500 == 0:
                    print(f"  {n}/{len(remaining)}")
    finally:
        pool.shutdown(cancel_futures=True)

    movies = [done[i] for i in ids if i in done]
    with gzip.open(OUTPUT, "wt", encoding="utf-8") as f:
        json.dump(movies, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Done. Movies written to {OUTPUT.name}: {len(movies)}")
    failed = to_download(ids, done)
    if failed:
        print(f"{len(failed)} failed. Run it again to retry only those.")


if __name__ == "__main__":
    main()
