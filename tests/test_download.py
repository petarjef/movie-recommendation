import json

import download
from download import download_movie, extract_movie, find_trailer, load_cache, to_download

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


def video(key, type="Trailer", site="YouTube", official=True, published="2021-07-22"):
    return {"key": key, "type": type, "site": site, "official": official, "published_at": published}


def test_trailer_is_the_oldest_official_one_on_youtube():
    videos = [
        video("anniversary", published="2031-01-01"),
        video("fan", official=False, published="2020-01-01"),
        video("first"),
        video("clip", type="Clip", published="2019-01-01"),
        video("vimeo", site="Vimeo", published="2019-01-01"),
    ]
    assert find_trailer(videos) == "first"


def test_no_trailer():
    assert find_trailer([]) is None
    assert find_trailer([video("clip", type="Clip")]) is None
    assert extract_movie({"id": 1, "title": "X"})["trailer"] is None


def test_foreign_movie_without_an_english_trailer_gets_one_in_its_own_language(monkeypatch):
    asked = []

    def fetch(path, key, params=None):
        asked.append((path, params.get("language")))
        if path.endswith("/videos"):
            return {"results": [video("french")]}
        return {"id": 194, "title": "Amélie", "original_language": "fr", "videos": {"results": []}}

    monkeypatch.setattr(download, "fetch", fetch)
    assert download_movie(194, "key")["trailer"] == "french"
    assert asked == [("/movie/194", "en-US"), ("/movie/194/videos", "fr")]


def test_movies_saved_before_there_were_trailers_are_downloaded_again():
    done = {1: {"id": 1}, 2: {"id": 2, "trailer": None}, 3: {"id": 3, "trailer": "abc"}}
    assert to_download([1, 2, 3, 4], done) == [1, 4]
