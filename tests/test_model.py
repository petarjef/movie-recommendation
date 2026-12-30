import json
from pathlib import Path

from model import AT_LEAST, export, load, pick_trailer, recommend, series_hit_rate

MOVIES = json.loads(Path(__file__).with_name("sample_movies.json").read_text(encoding="utf-8"))


def find(title, year):
    return next(i for i, m in enumerate(MOVIES) if m["title"] == title and m["year"] == year)


def test_sequel_is_the_first_recommendation():
    recommendations = recommend(MOVIES)
    assert recommendations[find("Dune", 2021)][0] == find("Dune: Part Two", 2024)


def movie(title, keywords, genres=("Drama",), votes=1000):
    return {"title": title, "year": 2000, "genres": list(genres), "keywords": list(keywords),
            "directors": [], "actors": [], "plot": "", "votes": votes}


SHARKS = [movie(f"Shark {i}", ["shark", "beach"], ["Horror"]) for i in range(8)]
CHESS = [movie(f"Chess {i}", ["chess", "school"], ["Family"]) for i in range(5)]


def test_list_is_as_long_as_there_are_similar_movies():
    recommendations = recommend(SHARKS + CHESS)
    assert sorted(recommendations[0]) == [1, 2, 3, 4, 5, 6, 7]
    assert sorted(recommendations[8]) == [9, 10, 11, 12]


def test_loosely_similar_movies_only_fill_up_a_short_list():
    loose = [movie(f"Loose {i}", ["beach", f"a{i}", f"b{i}", f"c{i}", f"d{i}"], [f"G{i}"]) for i in range(9)]
    assert len(recommend(loose, cutoff=0.9)[0]) == AT_LEAST


def test_better_known_movie_goes_first_when_the_rest_is_equal():
    movies = [movie("A", ["shark"]), movie("Unknown", ["shark"], votes=400), movie("Known", ["shark"], votes=20000)]
    movies += CHESS
    assert recommend(movies)[0] == [2, 1]


def test_load_drops_mood_tags(tmp_path):
    path = tmp_path / "movies.json"
    path.write_text(json.dumps([movie("A", ["amused", "jazz", "hilarious", "aftercreditsstinger"])]), encoding="utf-8")
    assert load(path)[0]["keywords"] == ["jazz"]


def test_movie_does_not_recommend_itself():
    assert all(i not in row for i, row in enumerate(recommend(MOVIES)))


def test_empty_fields_do_not_break_the_model():
    empty = {"title": "Empty", "year": None, "genres": [], "keywords": [], "directors": [], "actors": [], "plot": ""}
    recommendations = recommend(MOVIES + [empty])
    assert recommendations[-1] == []
    assert all(len(MOVIES) not in row for row in recommendations)


def test_series_hit_rate():
    movies = [{"series": "S"}, {"series": "S"}, {"series": None}]
    assert series_hit_rate(movies, [[1], [0], [0]]) == 1.0
    assert series_hit_rate(movies, [[2], [2], [0]]) == 0.0
    assert series_hit_rate([{"series": None}], [[]]) is None


def test_hit_rate_looks_only_at_the_first_k():
    movies = [{"series": "S"}, {"series": "S"}, {"series": None}]
    assert series_hit_rate(movies, [[2, 1], [2, 0], []], k=1) == 0.0


def test_export(tmp_path):
    export(MOVIES, recommend(MOVIES), tmp_path / "data.json", demo=True)
    d = json.loads((tmp_path / "data.json").read_text(encoding="utf-8"))
    assert d["demo"] is True
    assert len(d["movies"]) == len(MOVIES)
    dune = d["movies"][find("Dune", 2021)]
    assert set(dune) == {"i", "t", "o", "l", "y", "r", "p", "g", "d", "a", "k", "v", "s"}
    assert dune["i"] == 1
    assert dune["d"] == ["Denis Villeneuve"]
    assert dune["g"] == ["Science Fiction", "Adventure"]
    assert all(isinstance(i, int) for i in dune["s"])


def test_export_writes_the_plots_in_the_same_order(tmp_path):
    export(MOVIES, recommend(MOVIES), tmp_path / "data.json")
    plots = json.loads((tmp_path / "plots.json").read_text(encoding="utf-8"))
    assert plots == [m["plot"] for m in MOVIES]


def trailer(key, name="Official Trailer", type="Trailer", official=True, published="2014-07-30"):
    return {"key": key, "name": name, "type": type, "official": official, "published": published}


def test_main_trailer_comes_before_teasers():
    teaser = trailer("teaser", name="Interstellar - Teaser Trailer", published="2013-12-14")
    news = trailer("news", name="Date Announcement", published="2013-11-01")
    assert pick_trailer([teaser, news, trailer("main")]) == "main"
    assert pick_trailer([trailer("short", type="Teaser", published="2013-01-01"), trailer("main")]) == "main"
    assert pick_trailer([teaser, trailer("main", official=False)]) == "main"
    assert pick_trailer([teaser]) == "teaser"  # better than nothing


def test_oldest_official_trailer_wins():
    anniversary = trailer("anniversary", published="2024-01-01")
    fan = trailer("fan", official=False, published="2010-01-01")
    assert pick_trailer([anniversary, fan, trailer("first")]) == "first"
    assert pick_trailer([]) is None


def test_trailers_for_re_releases_come_after_the_original_one():
    again = trailer("again", name="2010 Re-Release Trailer", published="2010-09-01")
    original = trailer("original", official=False, published="2011-01-01")
    assert pick_trailer([again, original]) == "original"
    assert pick_trailer([again, trailer("short", type="Teaser")]) == "again"
    remembered = trailer("remembered", name="Original Trailer - 20th Anniversary", published="2010-01-01")
    assert pick_trailer([remembered, original]) == "remembered"


def test_videos_that_say_trailer_come_before_those_that_do_not():
    die_hard = [
        trailer("anniversary", name="30th Anniversary Trailer", published="2018-07-15"),
        trailer("christmas", name="The Greatest Christmas Story", published="2018-12-18"),
        trailer("original", name="Original Trailer", official=False, published="2024-04-26"),
    ]
    assert pick_trailer(die_hard) == "original"
    french = trailer("french", name="Bande-annonce officielle")
    assert pick_trailer([french, trailer("fan", name="English Trailer", official=False)]) == "french"
    assert pick_trailer([trailer("only", name="First Look")]) == "only"


def test_dead_trailers_are_skipped(tmp_path):
    both = [trailer("private"), trailer("works", published="2015-01-01")]
    assert pick_trailer(both, dead={"private"}) == "works"
    assert pick_trailer(both, dead={"private", "works"}) is None
    movies = [{**MOVIES[0], "trailers": both}, *MOVIES[1:]]
    export(movies, recommend(movies), tmp_path / "data.json", dead={"private"})
    assert json.loads((tmp_path / "data.json").read_text(encoding="utf-8"))["movies"][0]["v"] == "works"


def test_export_adds_the_serbian_titles(tmp_path):
    movies = [{"id": 438631, "title": "Dune"}, {"id": 2, "title": "Unknown"}]
    export(movies, [[], []], tmp_path / "data.json", serbian={"438631": ["Dina"]})
    out = json.loads((tmp_path / "data.json").read_text(encoding="utf-8"))["movies"]
    assert [m["l"] for m in out] == [["Dina"], []]
