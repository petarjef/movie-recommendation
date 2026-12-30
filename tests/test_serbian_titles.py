from serbian_titles import clean, collect

DUNE = {"id": 438631, "title": "Dune", "original": "Dune"}


def row(movie_id, title):
    return {"id": {"value": str(movie_id)}, "title": {"value": title}}


def test_cyrillic_becomes_latin():
    assert clean("Бекство из Шошенка") == "Bekstvo iz Šošenka"
    assert clean("Љубав, Џокер и Ђанго") == "Ljubav, Džoker i Đango"


def test_notes_that_tell_apart_wikipedia_articles_are_dropped():
    assert clean("До голе коже (филм)") == "Do gole kože"
    assert clean("Марија (филм из 2024)") == "Marija"
    assert clean("Titanic (film, 1997)") == "Titanic"
    assert clean("До неба (2009) филм") == "Do neba"
    assert clean("(Ne)očekivano") == "(Ne)očekivano"


def test_the_same_title_in_both_scripts_is_kept_once():
    assert collect([DUNE], [row(438631, "Дина"), row(438631, "Dina")]) == {"438631": ["Dina"]}


def test_titles_the_movie_already_has_are_left_out():
    movie = {"id": 7, "title": "The Raid: Redemption", "original": "Serbuan maut"}
    rows = [row(7, "The Raid - Redemption"), row(7, "Serbuan Maut"), row(7, "Рација")]
    assert collect([movie], rows) == {"7": ["Racija"]}


def test_movies_without_a_serbian_title_are_not_in_the_result():
    assert collect([DUNE], [row(438631, "Dune")]) == {}
