# Statistics

Counts visits and searches on the website. The numbers are on the [admin page](https://petarjef.github.io/movie-recommendation/admin/), behind a password.

`worker.js` runs on Cloudflare Workers and saves the numbers to a D1 database. `docs/visits.js` sends them from the website, and `docs/admin/` shows them.

## What is counted

One person counts once a day for each thing, so clicking the same movie ten times doesn't change the numbers.

- **Visits**: every time the website is opened. Refreshing or coming back within 30 minutes isn't a new visit.
- **Unique visitors**: different people on one day. Somebody who comes on two days counts twice.
- **Searches**: movies somebody got similar movies for, also from the "Find similar movies" button.
- **Most opened**: tickets that were clicked.
- **Not found**: what people typed and pressed Enter, but it isn't on the list.
- **Letterboxd used**: people who got movies from their ratings. The ratings aren't sent.
- The website they came from, the country, and if it was a phone or a computer.

A day starts at midnight in Belgrade. Known bots are left out, and so is every browser where the admin has logged in.

To know who was already counted, the server makes a hash of the IP address, the browser, what they did and a random salt. It deletes the salt and the hashes when the first message of the next day comes, and it never saves the IP address itself. The same person on a phone and a computer counts as two, and two people with the same browser on the same Wi-Fi can count as one.

## Looking at the numbers

- **Total**: "All time", or the last 7 or 30 days, with a table that has every day in its own row.
- **One day**: click a day in the table or the chart, or choose a date. It shows the same numbers and lists for only that day, so also how many people looked for each movie. The arrows go to the day before and after.

A list shows the first 10, and the rest after a click, up to 500.

## Setting it up

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and Node. In this folder:

1. `npx wrangler login`
2. `npx wrangler deploy` makes the database and prints the address of the server. On a new account, first delete `database_id` from `wrangler.toml`.
3. `npx wrangler d1 execute movie-recommendation --remote --file schema.sql`
4. `npx wrangler secret put ADMIN_PASSWORD` asks for the password. Use a long one.
5. Put the address from step 2 in `docs/visits.js`, as `STATS_SERVER`.

To change the password, repeat step 4. It also logs out everybody.

## Trying it out on your computer

1. Copy `.dev.vars.example` to `.dev.vars`.
2. `npx wrangler d1 execute movie-recommendation --local --file schema.sql`
3. `npx wrangler dev`
4. In the main folder: `python -m http.server 8000 --directory docs`, then open http://localhost:8000/admin/
