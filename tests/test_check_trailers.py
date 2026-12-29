from check_trailers import find_dead


def movie(*keys):
    return {"trailers": [
        {"key": k, "name": "Trailer", "type": "Trailer", "official": True, "published": str(n)} for n, k in enumerate(keys)
    ]}


def test_checks_the_next_trailer_only_when_the_first_one_is_gone():
    checked = []

    def gone(key):
        checked.append(key)
        return key in {"private", "deleted"}

    movies = [movie("private", "deleted", "works", "extra"), movie("fine", "spare"), movie()]
    assert find_dead(movies, gone) == {"private", "deleted"}
    assert sorted(checked) == ["deleted", "fine", "private", "works"]
