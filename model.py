"""Works out the similar movies for every movie in advance and writes docs/data.json and docs/plots.json.

Usage:  python model.py [movies.json.gz]

Every feature of a movie (genres, keywords, directors, actors, plot) becomes
a TF-IDF vector, so rare things (the same director) are worth more than common ones
(the genre "Drama"). "Themes" are learned from which keywords and plot words appear
together, so a movie about the "mafia" is also close to one about a "gangster".
The similarity of two movies is the weighted average of the cosine similarities of the
features, from 0 to 1, and only movies above CUTOFF are recommended.
"""
import gzip
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy import sparse
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.preprocessing import normalize

FOLDER = Path(__file__).resolve().parent
DEAD_TRAILERS = FOLDER / "dead_trailers.json"  # made by check_trailers.py
SERBIAN_TITLES = FOLDER / "serbian_titles.json"  # made by serbian_titles.py

WEIGHTS = {"keywords": 1.0, "themes": 0.7, "genres": 0.5, "plot": 0.5, "directors": 0.12, "actors": 0.25, "year": 0.1}
CUTOFF = 0.255  # how similar a movie has to be to get on the list
AT_LEAST = 3  # the closest movies are shown even when none of them passes the cutoff
KNOWN = 0.015  # small bonus for movies that more people have voted for
SCORED = 12  # how many of the first recommendations series_hit_rate looks at

# TMDB tags that say nothing about the movie: scenes after the credits and the mood of whoever added the tag
NOISE = {"aftercreditsstinger", "duringcreditsstinger", "matter of fact", "mean spirited"} | set(
    """
    absurd admiring adoring aggressive ambiguous amused angry antagonistic anxious apathetic
    appreciative approving ardent arrogant assertive audacious authoritarian awestruck baffled
    bewildered bitter bold brisk callous calm candid casual cautionary celebratory cheerful clinical
    comforting commanding compassionate complex complicated conceited condescending confused
    contemptuous critical curious cynical defiant demeaning depressing desperate detached didactic
    direct disapproving disdainful disgusted disheartening distressing disturbed dramatic dreary
    dubious earnest egotistical embarrassed empathetic enchant enraged enthusiastic euphoric excited
    exhilarated exuberant factual familiar farcical ferocious foreboding frantic frightened
    frustrated gentle grand grim harsh hateful hilarious hopeful hopeless horrified impassioned
    impatient incredulous indifferent informative inquisitive inspirational intense intimate
    introspective irreverent joyful joyous lighthearted loving macabre malicious meditative
    melancholy melodramatic mischievous mocking mysterious nostalgic objective ominous optimistic
    outrageous patronizing pessimistic philosophical playful powerful pretentious provocative
    questioning reassuring reflective relaxed reverent ridiculous romantic sarcastic scathing
    sceptical semi-autobiographical sentimental serene serious shocking sincere sinister
    straightforward suspenseful sympathetic taunting tense thoughtful tragic urgent vibrant
    vindictive virtuous whimsical wistful witty wonder zealous
    """.split()
)


def load(path):
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        movies = json.load(f)
    for movie in movies:
        movie["keywords"] = [k for k in movie.get("keywords") or [] if k not in NOISE]
    return movies


def _terms(movies, field):
    return TfidfVectorizer(analyzer=lambda terms: terms).fit_transform([m.get(field) or [] for m in movies])


def _keywords(movies):
    """Like TF-IDF, but rare keywords count even more, and a movie with only one or two
    keywords doesn't get the full score for sharing one."""
    counts = CountVectorizer(analyzer=lambda terms: terms).fit_transform([m.get("keywords") or [] for m in movies])
    movies_with = np.asarray((counts > 0).sum(axis=0)).ravel()
    x = counts @ sparse.diags(np.log((1 + len(movies)) / (1 + movies_with)) ** 2)
    length = np.sqrt(np.asarray(x.multiply(x).sum(axis=1)).ravel())
    typical = np.median(length[length > 0]) if length.any() else 1
    return sparse.diags(1 / np.sqrt(0.4 * length**2 + 0.6 * typical**2)) @ x


def _plot(movies):
    vectorizer = TfidfVectorizer(stop_words="english", max_features=30000, sublinear_tf=True)
    return vectorizer.fit_transform([m.get("plot") or "" for m in movies])


def _themes(movies, count=200):
    text = [" ".join((m.get("keywords") or []) * 2) + " " + (m.get("plot") or "") for m in movies]
    words = TfidfVectorizer(stop_words="english", min_df=2, sublinear_tf=True).fit_transform(text)
    x = sparse.hstack([normalize(_keywords(movies)), words]).tocsr()
    count = min(count, min(x.shape) - 1)
    return normalize(TruncatedSVD(count, random_state=0).fit_transform(x)).astype(np.float32)


def _block(movies, field):
    try:
        if field == "keywords":
            return _keywords(movies)
        return _plot(movies) if field == "plot" else _terms(movies, field)
    except ValueError:  # no movie has this field
        return None


def recommend(movies, weights=None, cutoff=CUTOFF, at_least=AT_LEAST):
    """For every movie, the indices of the movies similar to it, best match first."""
    weights = weights or WEIGHTS
    total = sum(weights.values())
    blocks = []
    for field in weights.keys() - {"themes", "year"}:
        block = _block(movies, field)
        if block is not None:
            # square root of the weight, so the dot product gives weight * cosine similarity
            blocks.append(block * np.sqrt(weights[field] / total))
    x = sparse.hstack(blocks).tocsr()
    themes = _themes(movies) * np.sqrt(weights["themes"] / total) if "themes" in weights else None
    year = np.array([m.get("year") or np.nan for m in movies], dtype=float)
    votes = np.log10([1 + (m.get("votes") or 0) for m in movies])
    known = KNOWN * (votes - votes.mean()) / (votes.std() or 1)

    result = []
    for start in range(0, len(movies), 1000):  # in chunks, so it fits in memory
        rows = slice(start, start + 1000)
        similarity = (x[rows] @ x.T).toarray()
        if themes is not None:
            similarity += themes[rows] @ themes.T
        something_shared = similarity > 0.01
        if "year" in weights:  # 1 for the same year, about a third for 15 years apart
            years_apart = np.abs(year[rows, None] - year[None])
            similarity += weights["year"] / total * np.nan_to_num(np.exp(-years_apart / 15))
        similarity += known
        similarity[~something_shared] = -1
        for j, row in enumerate(similarity):
            row[start + j] = -1  # a movie doesn't recommend itself
            chosen = np.flatnonzero(row >= cutoff)
            if len(chosen) < at_least:
                chosen = np.argpartition(-row, min(at_least, len(row) - 1))[:at_least]
            chosen = chosen[np.argsort(-row[chosen], kind="stable")]
            result.append([int(i) for i in chosen if row[i] > -1])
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


def pick_trailer(trailers, dead=()):
    """Returns the YouTube key of the main trailer that isn't dead, or None if there isn't any."""
    trailers = [t for t in trailers if t["key"] not in dead]

    def order(t):
        name = t["name"].lower()
        # some teasers are saved as ordinary trailers, so the name counts too
        teaser = t["type"] == "Teaser" or re.search(r"teaser|announce|sneak", name)
        again = re.search(r"anniversary|re-?release|re-?issue|remaster|restor|blu-?ray|dvd", name) and "original" not in name
        # the rest are first looks, TV spots and so on
        called_trailer = re.search(r"trailer|tráiler|bande.annonce|трейлер|予告|예고|预告|預告", name)
        return bool(teaser), bool(again), not called_trailer, not t["official"], t["published"] or "9999"

    return min(trailers, key=order)["key"] if trailers else None


def export(movies, recommendations, path, demo=False, dead=(), serbian=None):
    serbian = serbian or {}
    out = []
    for i, m in enumerate(movies):
        original = m.get("original")
        out.append(
            {
                "i": m["id"],  # for the link to Letterboxd
                "t": m["title"],
                "o": original if original != m["title"] else None,
                "l": serbian.get(str(m["id"]), []),  # Serbian titles, only for the search
                "y": m.get("year"),
                "r": round(m.get("rating") or 0, 1),
                "p": m.get("poster"),
                "g": m.get("genres") or [],
                # docs/reasons.js turns these into the explanation on the ticket
                "d": m.get("directors") or [],
                "a": m.get("actors") or [],
                "k": m.get("keywords") or [],
                "v": pick_trailer(m.get("trailers") or [], dead),  # the key of the YouTube video
                "s": recommendations[i],
            }
        )
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    # the plots are in their own file, which the site loads only once there are tickets to click
    plots = [m.get("plot") or "" for m in movies]
    for file, content in ((path, {"demo": demo, "movies": out}), (path.with_name("plots.json"), plots)):
        with open(file, "w", encoding="utf-8") as f:
            json.dump(content, f, ensure_ascii=False, separators=(",", ":"))


def main(args):
    source = Path(args[0]) if args else FOLDER / "movies.json.gz"
    if not source.exists():
        raise SystemExit(f"{source.name} is missing. Run this first: python download.py")
    movies = load(source)
    recommendations = recommend(movies)
    dead = set(json.loads(DEAD_TRAILERS.read_text(encoding="utf-8"))) if DEAD_TRAILERS.exists() else set()
    serbian = json.loads(SERBIAN_TITLES.read_text(encoding="utf-8")) if SERBIAN_TITLES.exists() else {}
    export(movies, recommendations, FOLDER / "docs" / "data.json", demo="sample" in source.name, dead=dead, serbian=serbian)
    lengths = [len(r) for r in recommendations]
    print(f"Movies written to docs/data.json: {len(movies)}")
    print(f"Recommendations per movie: {np.median(lengths):.0f} in the middle, {max(lengths)} at most")

    full = series_hit_rate(movies, recommendations)
    genre_only = series_hit_rate(movies, recommend(movies, weights={"genres": 1.0}, at_least=SCORED))
    if full is not None:
        print(f"Sequels found among the first {SCORED} recommendations:")
        print(f"  full model:  {full:.1%}")
        print(f"  genre only:  {genre_only:.1%}")


if __name__ == "__main__":
    main(sys.argv[1:])
