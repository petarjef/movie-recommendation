# Movie Recommendation

Type in a movie you like and get a list of similar ones, or add your Letterboxd ratings and get movies based on all of them. The website has 9,890 movies.

Try it: https://petarjef.github.io/movie-recommendation/

![Art deco cinema box office with a popcorn machine and a film projector](docs/preview.jpg)

## How it works

Every movie is described by five things: genre, keywords, director, the first five actors and the plot summary. The data comes from TMDB.

`model.py` turns each of these into numbers with TF-IDF, which gives rare things more weight than common ones. Two movies about chess end up closer than two movies that are both just "Drama".

It also learns which keywords and plot words tend to appear together. That way a movie about the mafia is close to one about a gangster, even if they don't share a single keyword.

Then it compares every movie with every other one and gives each pair a similarity from 0 to 1. Keywords count the most, then themes, genre and plot, then actors and director. The year and how well known a movie is add a little at the end.

Only movies above a set similarity get on the list, so its length depends on the movie. A typical list has about 18 movies. The shortest have 3 and the longest have more than 100.

To check it, I looked at movies that belong to a series. On average 91% of the other parts of a series show up in the first 12 recommendations. With genre alone it is 21%.

## The website

The website only reads the lists that `model.py` saved, so it runs on GitHub Pages without a server. Search for a movie and the similar ones come out as cinema tickets. Each ticket says why the movie was picked, for example the same director or shared themes. Click a ticket to read what the movie is about and watch the trailer, and from there you can look for movies similar to that one.

You can also type the Serbian title, in Latin or Cyrillic, so "dina" finds Dune. These titles come from Wikidata, which has them for about 4,200 of the movies, mostly the better known ones.

Click the cash register to use your Letterboxd account. Letterboxd lets you download your data as a ZIP file, and the website reads the ratings from it. A movie gets points when it is on the list of something you rated high, and loses points when it is on the list of something you rated low. Movies you have already watched are left out, and you can choose a genre. The file is read in your browser and isn't sent anywhere.

The cinema in the background is a 3D scene made in Blender with Python. The popcorn, the projector, the cash register and the staff door have sounds, which are computed in the browser with JavaScript.

## Statistics

The website counts visits and the movies people look for, and I see the numbers on a page with a password, behind the STAFF ONLY door. A small server on Cloudflare keeps them, and the website works the same without it. How to set it up is in [stats/README.md](stats/README.md).

## Privacy

The website has no accounts, cookies or ads.

I keep totals for each day, with no time limit: visits, visitors, movies people looked for or opened, and how many people used a Letterboxd file. I also count the website they came from, the country, and if it was a phone or a computer. If you press Enter on a title that isn't on the list, what you typed is saved too, so please don't type anything personal.

IP addresses aren't saved. To count a person only once a day, the server turns the IP address, the browser and a random number into a code. It deletes the code when the first visitor of the next day comes.

Your Letterboxd movies and ratings stay in your browser until you click "Forget my movies".

Your browser gets the website from GitHub and the posters from TMDB, and sends the statistics to Cloudflare, so all three see your IP address.

## Issues

For issues, contact petarjeftic14@gmail.com.

---

This product uses the TMDB API but is not endorsed or certified by TMDB. It is not affiliated with Letterboxd.
