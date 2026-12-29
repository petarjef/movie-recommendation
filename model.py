"""Works out the similar movies for every movie in advance and writes docs/data.json.

Usage:  python model.py [movies.json.gz]

The idea: every feature of a movie (genres, keywords, directors, actors, plot) becomes
a TF-IDF vector, so rare things (the same director) are worth more than common ones
(the genre "Drama"). The similarity of two movies is the sum of the cosine similarities
of the features, each with its own weight.
"""
import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer

WEIGHTS = {"genres": 1.0, "keywords": 1.0, "directors": 0.6, "actors": 0.3, "plot": 0.4}
K = 100  # recommendations per movie; more than this would make data.json too big for a phone
SCORED = 12  # how many of the first recommendations series_hit_rate looks at
# TMDB tags that say nothing about the movie (a scene after the credits)
NOISE = {"aftercreditsstinger", "duringcreditsstinger"}


def load(path):
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        movies = json.load(f)
    for movie in movies:
        movie["keywords"] = [k for k in movie.get("keywords") or [] if k not in NOISE]
    return movies


def _block(movies, field):
    if field == "plot":
        vectorizer = TfidfVectorizer(stop_words="english", max_features=30000, sublinear_tf=True)
        documents = [m.get(field) or "" for m in movies]
    else:  # a list of ready-made terms, such as actor names
        vectorizer = TfidfVectorizer(analyzer=lambda terms: terms)
        documents = [m.get(field) or [] for m in movies]
    try:
        return vectorizer.fit_transform(documents)
    except ValueError:  # no movie has this field
        return None


def recommend(movies, k=K, weights=None):
    """For every movie, the indices of up to k most similar ones, best match first."""
    blocks = []
    for field, weight in (weights or WEIGHTS).items():
        block = _block(movies, field)
        if block is not None:
            # square root of the weight, so the dot product gives weight * cosine similarity
            blocks.append(block * np.sqrt(weight))
    x = sparse.hstack(blocks).tocsr()

    result = []
    for start in range(0, len(movies), 1000):  # in chunks, so it fits in memory
        similarity = (x[start : start + 1000] @ x.T).toarray()
        for j, row in enumerate(similarity):
            row[start + j] = -1  # a movie doesn't recommend itself
            order = np.argsort(-row, kind="stable")[:k]
            result.append([int(i) for i in order if row[i] > 0])
    return result


def series_hit_rate(movies, recommendations, k=SCORED):
    """What share of the other movies in a series is among the first k recommendations (0 to 1)."""
    groups = defaultdict(set)
    for i, m in enumerate(movies):
        if m.get("series"):
            groups[m["series"]].add(i)
    shares = [
        len((members - {i}) & set(recommendations[i][:k])) / min(len(members) - 1, k)
        for members in groups.values()
        if len(members) > 1
        for i in members
    ]
    return sum(shares) / len(shares) if shares else None


def export(movies, recommendations, path, demo=False):
    out = []
    for i, m in enumerate(movies):
        original = m.get("original")
        out.append(
            {
                "t": m["title"],
                "o": original if original != m["title"] else None,
                "y": m.get("year"),
                "r": round(m.get("rating") or 0, 1),
                "p": m.get("poster"),
                "g": m.get("genres") or [],
                # docs/reasons.js turns these into the explanation on the ticket
                "d": m.get("directors") or [],
                "a": m.get("actors") or [],
                "k": m.get("keywords") or [],
                "s": recommendations[i],
            }
        )
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"demo": demo, "movies": out}, f, ensure_ascii=False, separators=(",", ":"))


def main(args):
    folder = Path(__file__).resolve().parent
    source = Path(args[0]) if args else folder / "movies.json.gz"
    if not source.exists():
        raise SystemExit(f"{source.name} is missing. Run this first: python download.py")
    movies = load(source)
    recommendations = recommend(movies)
    export(movies, recommendations, folder / "docs" / "data.json", demo="sample" in source.name)
    print(f"Movies written to docs/data.json: {len(movies)}")

    full = series_hit_rate(movies, recommendations)
    genre_only = series_hit_rate(movies, recommend(movies, weights={"genres": 1.0}))
    if full is not None:
        print(f"Sequels found among the first {SCORED} recommendations:")
        print(f"  full model:  {full:.1%}")
        print(f"  genre only:  {genre_only:.1%}")


if __name__ == "__main__":
    main(sys.argv[1:])
