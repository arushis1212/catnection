# Catnection

Catnection is a free daily browser game with kittens. Get from one thing to another, like JFK to matcha, by naming what connects them, with Wikipedia as the referee.
The more obscure your stops, the higher your score.

**Play it:** https://catnection.vercel.app

## How it works

- Everyone gets the same pair each day. You can also play a random pair, or make your own and share the link.
- The referee checks links, names, defining traits and articles that explain how both subjects relate. It uses the current article’s link labels and context to choose between meanings. Recurring dialogue on the matching Wikiquote page can support an intermediate stop.
- The final connection needs stronger evidence. A defining trait, a direct fact such as a birthplace or creator, an opening link, repeated discussion or links in both directions can win the game. This applies whether the game finishes automatically or you type the destination.
- Points come from how rarely people look a stop up. Countries, states, big cities and dates don't count.
- You get 45 seconds a photo, five photos and three kittens. A wrong guess sends a kitten to sleep.
- Or play in peace, with no timer, no photo limit and no way to lose. You can also carry on in peace after losing.

## Run it yourself

There is nothing to install or build.

- `npm start`, then open http://localhost:4173
- `npm test` runs the tests

Everything pushed to `main` goes live on Vercel by itself. Uploading the files to Vercel by hand also works, but leaves out its visitor counter.

The text file with a long name in the main folder is a public key for [IndexNow](https://www.indexnow.org), which tells Bing and others when the page changes.

Articles and photos come live from Wikipedia. Article text is under CC BY-SA 4.0. Dialogue excerpts link to their Wikiquote pages.
Visits and results are counted with Vercel Web Analytics, without cookies. It never sees what people type.
Catnection isn't affiliated with Wikipedia, the Wikimedia Foundation or Krillion.
