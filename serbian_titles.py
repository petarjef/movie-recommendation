"""Finds the Serbian titles of the movies on Wikidata and saves them in serbian_titles.json.

Usage:  python serbian_titles.py
Then run model.py, which adds them to the site, so typing "dina" finds Dune.
"""
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from model import FOLDER, SERBIAN_TITLES, load

THREADS = 4  # Wikidata allows 5 at once
AT_ONCE = 500  # movies in one question

# P4947 is the TMDB number of a movie. "sh" is Serbo-Croatian, which often has a Serbian title too.
QUERY = """SELECT ?id ?title WHERE {
  VALUES ?id { %s }
  ?movie wdt:P4947 ?id ; rdfs:label|skos:altLabel ?title .
  FILTER(LANG(?title) IN ("sr", "sr-ec", "sr-el", "sh", "sh-cyrl", "sh-latn"))
}"""

LATIN = dict(zip("абвгдђежзијклљмнњопрстћуфхцчџш", "a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š".split()))
LATIN = str.maketrans(LATIN | {c.upper(): latin.capitalize() for c, latin in LATIN.items()})


def clean(title):
    """Writes the title in Latin, without the "(film, 1997)" that Wikipedia adds to some of them."""
    title = title.translate(LATIN)
    return re.sub(r"\s*\([^)]*(film|\d{4})[^)]*\)(\s*film$)?", "", title, flags=re.IGNORECASE).strip()


def simplify(title):
    return re.sub(r"[\W_]+", " ", title).strip().casefold()


def collect(movies, rows):
    """The Serbian titles for every movie, without those it already has in English or as the original."""
    found = {}
    for row in rows:
        found.setdefault(row["id"]["value"], []).append(clean(row["title"]["value"]))
    result = {}
    for movie in movies:
        known = {simplify(movie["title"]), simplify(movie.get("original") or ""), ""}
        titles = {}
        for title in sorted(found.get(str(movie["id"]), [])):
            if simplify(title) not in known:
                titles.setdefault(simplify(title), title)
        if titles:
            result[str(movie["id"])] = list(titles.values())
    return result


def ask(ids):
    query = QUERY % " ".join(f'"{i}"' for i in ids)
    headers = {"Accept": "application/sparql-results+json", "User-Agent": "film-title-lookup/1.0"}
    request = Request("https://query.wikidata.org/sparql", urlencode({"query": query}).encode(), headers)
    for attempt in range(5):
        try:
            with urlopen(request, timeout=70) as response:
                return json.load(response)["results"]["bindings"]
        except HTTPError as e:
            if e.code != 429 and e.code < 500:
                raise
        except (URLError, HTTPException, TimeoutError, ConnectionError, json.JSONDecodeError):
            pass
        time.sleep(5 * 2**attempt)
    raise SystemExit("Wikidata is not responding. Try again later.")


def main():
    movies = load(FOLDER / "movies.json.gz")
    ids = [m["id"] for m in movies]
    with ThreadPoolExecutor(THREADS) as pool:
        answers = pool.map(ask, [ids[i : i + AT_ONCE] for i in range(0, len(ids), AT_ONCE)])
        titles = collect(movies, [row for rows in answers for row in rows])
    lines = ",\n".join(f"{json.dumps(i)}: {json.dumps(t, ensure_ascii=False)}" for i, t in titles.items())
    SERBIAN_TITLES.write_text("{\n" + lines + "\n}\n", encoding="utf-8", newline="\n")
    print(f"Movies with a Serbian title written to {SERBIAN_TITLES.name}: {len(titles)} of {len(movies)}")


if __name__ == "__main__":
    main()
