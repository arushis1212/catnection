# Catnection

Catnection is a free daily browser game with kittens. Get from one thing to another, like JFK to matcha, by naming what connects them, with Wikipedia as the referee.
Surprising connections, a standout move and a short route can all boost your score.

**Play it:** https://catnection.vercel.app

## How it works

- Everyone gets the same pair each day. Random draws from a separate set of 60 playtested pairs. It avoids repeats until you've seen them all, even across reloads when browser storage is available. You can also make your own pair and share the link.
- Share a score without spoilers, or share your route to compare after a friend wins. The comparison link contains the article titles.
- Direct Wikidata statements can confirm a relationship. A browser with an available on-device language model can flag a possible word mix-up for a free retry. It cannot approve a move or supply evidence.
- The referee checks links, names, defining traits and articles that explain how both subjects relate. It uses the current article’s link labels and context to choose between meanings. Recurring dialogue on the matching Wikiquote page can support an intermediate stop.
- The final connection needs stronger evidence. A defining trait, a direct fact such as a birthplace or creator, an opening link, repeated discussion or links in both directions can win the game. This applies whether the game finishes automatically or you type the destination.
- Each stop earns 10–100 points. Obvious links and shared topics lower the score, while unexpected bridges can earn more. Only distinctive moves get a readership bonus, capped at six points. Moves worth 70 or more get a highlight in the recap. A win combines 70% of the average with 30% of the best move, plus five points for up to five photos (capped at 100). A direct win earns 10. Countries, states, big cities and dates don't count.
- You get three kittens and 45 seconds per photo. Timed rounds allow two to five intermediate photos depending on the pair. Some rounds show one shortcut to skip. Trying it costs nothing. Peace mode removes this restriction. The last photo must connect both sides. A miss costs a kitten and leaves the slot open for another try. Trying the same article again at that stop costs nothing, even under another name. In a sprint, a valid last photo that falls short ends the round.
- Or play in peace, with no timer, no photo limit and no way to lose. You can also carry on in peace after losing.
- Outside sprint mode, “Stuck?” can give a clue from the current article after a miss, timeout or three stops. On the last kitten or final photo, Daily and Random also offer a question to help you work backwards from the goal. The clock keeps running and clues cost no points or lives.
- A late clarification, unclear ruling or failed lookup leaves you at least five seconds to respond. This can happen once per countdown. Add a medium such as “movie” or “book” to narrow a title. Use the arrow keys to navigate choices, Enter to check one or Escape to type something else.
- Win a timed Random or custom game and you can try to beat your score on the same pair. The best score carries through rematches until you leave or reload the page. Daily attempts and the queue of unseen Random pairs stay intact.
- “Show other routes” first checks known routes against current Wikipedia articles and the same referee used in play. If a route stops working, the game can search for new ones. “Look for others” starts a wider search.

## Scoring and suggestions

A move can earn extra credit when the two articles on either side of it independently explain the connection. The scorer also checks for specific details shared by the articles in the quoted passage, even when Wikipedia leaves a key word unlinked. A film that repeats the goal's title earns less than an unexpected connection across subjects.

[Design notes and the evidence behind the changes](docs/game-design.md) cover spelling, article familiarity, score breakdowns and the daily pick. After a win you can reveal the pick without affecting your score. Shared score links pin the pair and preserve sprint or peace mode.

## Run it yourself

There is nothing to install or build.

- `npm start`, then open http://localhost:4173
- `npm test` runs the offline tests.
- `node scripts/replay.mjs` checks the sample games against live Wikimedia data. Add route numbers to check a subset, e.g. `node scripts/replay.mjs 3 17`. Each JSON line reports one move, continuing from the intended title even if a previous move failed. In `scripts/routes.json`, K means keep, P means review the explanation, A means recover a missed link, R means reject the original evidence and C means check which meaning was intended. Review replacement evidence by hand. The examples used for post-game reveals never enter the referee.
- `node scripts/playtest.mjs` plays complete example routes through the actual game state. Add one-based route IDs to run a subset. It checks the route as well as the win, counts spent lives and distinguishes running out of planned guesses from a loss. It makes rate-limited live requests without simulating typing time. Use `--plans path/to/plans.json` for custom routes with retries and explicit choices. See the top of the script for the format.
- `node scripts/playtest.mjs --plans scripts/recovery.json` checks seven previously unfinished pairs. These routes are test inputs only. A different route or an earlier automatic finish is reported for review.
- `node scripts/playtest.mjs --plans scripts/balance.json` tries 20 everyday plans, 15 plans for longer puzzles and four retries. Each plan can try alternatives. Compare the evidence as well as the outcome. A plan running out of ideas counts as abandoned even if the player still has kittens.
- `node scripts/playtest.mjs --practice` checks each Random route. All have at most five intermediate photos. Append new routes to `src/practice.js` so the browser's saved numeric positions stay valid.

Everything pushed to `main` goes live on Vercel by itself. Uploading the files to Vercel by hand also works, but leaves out its visitor counter.

The text file with a long name in the main folder is a public key for [IndexNow](https://www.indexnow.org), which tells Bing and others when the page changes.

Articles and photos come live from Wikipedia. Article text is under CC BY-SA 4.0. Dialogue excerpts link to their Wikiquote pages.
Visits and results are counted with Vercel Web Analytics, without cookies. It never sees what people type.
Catnection isn't affiliated with Wikipedia, the Wikimedia Foundation or Krillion.
