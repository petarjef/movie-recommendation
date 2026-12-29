import json
from pathlib import Path

from model import export, recommend, series_hit_rate

MOVIES = json.loads(Path(__file__).with_name("sample_movies.json").read_text(encoding="utf-8"))


def find(title, year):
    return next(i for i, m in enumerate(MOVIES) if m["title"] == title and m["year"] == year)


def test_sequel_is_the_first_recommendation():
    recommendations = recommend(MOVIES)
    assert recommendations[find("Dune", 2021)][0] == find("Dune: Part Two", 2024)


def test_recommends_more_than_12():
    assert len(recommend(MOVIES)[find("Dune", 2021)]) > 12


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
    assert set(dune) == {"t", "o", "y", "r", "p", "g", "d", "a", "k", "s"}
    assert dune["d"] == ["Denis Villeneuve"]
    assert dune["g"] == ["Science Fiction", "Adventure"]
    assert all(isinstance(i, int) for i in dune["s"])
