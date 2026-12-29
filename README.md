# Movie Recommendation

Type in a movie you like and get a list of 100 similar ones. It knows 9,823 movies.

Try it: https://petarjef.github.io/movie-recommendation/

![Art deco cinema box office with a popcorn machine and a film projector](docs/cinema-wide.jpg)

## How it works

Every movie is described by five things: genre, keywords, director, the first five actors and the plot summary. The data comes from TMDB.

The app turns each of these into numbers with TF-IDF, which gives rare things more weight than common ones. Two movies by the same director end up closer than two movies that are both just "Drama".

Then it compares every movie with every other one. It measures how similar they are on each of the five things (cosine similarity) and adds that up. Genre and keywords count the most, then director, plot and actors. The 100 closest movies are saved in order, best match first.

To check it, I looked at movies that belong to a series. On average 87% of the other parts of a series show up in the first 12 recommendations. With genre alone it is 22%.

## The website

The website only reads those saved lists, so it runs on GitHub Pages without a server. Search for a movie and the similar ones come out as cinema tickets. Each ticket says why the movie was picked, for example the same director or shared themes. Click a ticket to see what is similar to that movie.

The cinema in the background is a 3D scene made in Blender with Python.

---

This product uses the TMDB API but is not endorsed or certified by TMDB.
