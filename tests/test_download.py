import json

from download import extract_movie, load_cache

FULL = {
    "id": 438631,
    "title": "Dune",
    "original_title": "Dune",
    "release_date": "2021-09-15",
    "vote_average": 7.8,
    "vote_count": 13000,
    "poster_path": "/abc.jpg",
    "overview": "Paul Atreides travels to Arrakis.",
    "genres": [{"id": 878, "name": "Science Fiction"}],
    "belongs_to_collection": {"id": 1, "name": "Dune Collection"},
    "credits": {
        "cast": [{"name": f"Actor {i}", "order": i} for i in range(8)],
        "crew": [
            {"name": "Denis Villeneuve", "job": "Director"},
            {"name": "Someone Else", "job": "Producer"},
        ],
    },
    "keywords": {"keywords": [{"id": 1, "name": "desert"}]},
}


def test_full_response():
    m = extract_movie(FULL)
    assert m["year"] == 2021
    assert m["directors"] == ["Denis Villeneuve"]
    assert len(m["actors"]) == 5
    assert m["keywords"] == ["desert"]
    assert m["series"] == "Dune Collection"


def test_empty_response():
    m = extract_movie({"id": 1, "title": "X"})
    assert m["year"] is None
    assert m["genres"] == []
    assert m["series"] is None
    assert m["poster"] is None


def test_cache_skips_a_half_written_line(tmp_path):
    p = tmp_path / "c.jsonl"
    p.write_text(json.dumps({"id": 1, "title": "A"}) + "\n" + '{"id": 2, "tit', encoding="utf-8")
    assert list(load_cache(p)) == [1]
