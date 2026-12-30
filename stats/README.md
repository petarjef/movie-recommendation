# Statistics

Counts visits and searches on the website. The numbers are on the [admin page](https://petarjef.github.io/movie-recommendation/admin/), behind a password.

`worker.js` runs on Cloudflare Workers and saves the numbers to a D1 database. `docs/visits.js` sends them from the website, and `docs/admin/` shows them.

## What is counted

- **Visits**: every time the website is opened. Refreshing isn't a new visit.
- **Unique visitors**: different people on one day. Somebody who comes on two days counts twice.
- **Searches**: every movie somebody got similar movies for, also from the "Find similar movies" button.
- **Most opened**: tickets that were clicked.
- **Not found**: what people typed and pressed Enter, but it isn't on the list.
- **Letterboxd used**: how many times somebody got movies from their ratings. The ratings aren't sent.
- The website they came from, the country, and if it was a phone or a computer.

A day starts at midnight in Belgrade. Known bots are left out, and so is every browser where the admin has logged in.

To count unique visitors, the server makes a hash of the IP address, the browser and a random salt. The salt and the hashes are deleted with the first visit of the next day. The IP address itself is never saved.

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
