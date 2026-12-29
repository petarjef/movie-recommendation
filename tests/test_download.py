import json

import download
from download import download_movie, extract_movie, list_trailers, load_cache, to_download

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


def video(key, type="Trailer", site="YouTube"):
    return {"key": key, "name": f"Dune | {key}", "type": type, "site": site, "official": True, "published_at": "2021-07-22"}


def test_keeps_trailers_and_teasers_from_youtube():
    videos = [video("main"), video("short", type="Teaser"), video("clip", type="Clip"), video("vimeo", site="Vimeo")]
    assert [t["key"] for t in list_trailers(videos)] == ["main", "short"]
    assert list_trailers(videos)[0] == {
        "key": "main", "name": "Dune | main", "type": "Trailer", "official": True, "published": "2021-07-22",
    }
    assert extract_movie({"id": 1, "title": "X"})["trailers"] == []


def answers(monkeypatch, movie, videos):
    """Replaces TMDB with these two answers and returns the list of what was asked."""
    asked = []

    def fetch(path, key, params=None):
        asked.append((path, params.get("language")))
        return {"results": videos} if path.endswith("/videos") else movie

    monkeypatch.setattr(download, "fetch", fetch)
    return asked


def test_foreign_movie_without_an_english_trailer_also_gets_those_in_its_own_language(monkeypatch):
    movie = {"id": 194, "title": "Amélie", "original_language": "fr", "videos": {"results": [video("english", type="Teaser")]}}
    asked = answers(monkeypatch, movie, [video("french")])
    assert [t["key"] for t in download_movie(194, "key")["trailers"]] == ["english", "french"]
    assert asked == [("/movie/194", "en-US"), ("/movie/194/videos", "fr")]


def test_one_question_is_enough_when_there_is_an_english_trailer(monkeypatch):
    movie = {"id": 194, "title": "Amélie", "original_language": "fr", "videos": {"results": [video("english")]}}
    asked = answers(monkeypatch, movie, [])
    assert [t["key"] for t in download_movie(194, "key")["trailers"]] == ["english"]
    assert len(asked) == 1


def test_movies_saved_without_the_list_of_trailers_are_downloaded_again():
    done = {1: {"id": 1}, 2: {"id": 2, "trailer": "abc"}, 3: {"id": 3, "trailers": []}}
    assert to_download([1, 2, 3, 4], done) == [1, 2, 4]
