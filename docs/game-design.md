# What makes a surprising connection?

## What we can verify about Krillion

The [creator’s FAQ](https://krillion.io/faq) describes building a separate pool of acceptable answers for each question by combining reference sources, cleaning up duplicates and attaching alternative names. A spelling correction can land on a seemingly unrelated answer because it matched one of that entry’s aliases.

The author uses a database of how frequently words and names appear in writing when that works for the prompt. Other pools get a combination of model assistance and human review. The single featured answer is an editorial choice. The designer wants a small number of people to actually find it and enjoy the reveal.

According to [Krillion’s privacy page](https://krillion.io/privacy), guesses go to a server for checking. It describes discarding guest daily guesses after checking, retaining some practice data for tuning, and using completed scores associated with anonymous identifiers for rankings. A result percentile and the tier of an individual word measure different things.

### How common is Deep Cut in an answer list?

These counts come from the six questions available for dive 154 on an [unofficial archive](https://www.krillionanswers.io/about). Each link goes to the dated list. The denominator counts listed answers, with no weighting for how often people guessed them.

| Topic | Listed answers | Deep Cut (85 points) | Share of the list |
|---|---:|---:|---:|
| [Headwear](https://www.krillionanswers.io/answers/2026-12-16/name-something-you-wear-on-your-head) | 2,583 | 2,172 | 84.1% |
| [Round objects with holes](https://www.krillionanswers.io/answers/2026-12-16/name-something-round-with-a-hole-through-the-middle) | 2,604 | 2,286 | 87.8% |
| [Illnesses](https://www.krillionanswers.io/answers/2026-12-16/name-an-illness-you-can-catch-from-another-person) | 194 | 109 | 56.2% |
| [Fishing in games](https://www.krillionanswers.io/answers/2026-12-16/name-a-video-game-where-you-can-fish) | 5,065 | 4,722 | 93.2% |
| [Things that fly or float](https://www.krillionanswers.io/answers/2026-12-16/name-something-man-made-built-to-fly-or-float-in-the-air-excluding-motorized-vehicles-that-carry-people) | 698 | 552 | 79.1% |
| [One-on-one sports](https://www.krillionanswers.io/answers/2026-12-16/name-a-sport-whose-main-competitive-format-is-one-on-one) | 1,225 | 1,098 | 89.6% |

A small handful of familiar answers could attract most of the guesses, even when thousands of answers earn 85. That would make it hard to *think of* a Deep Cut while leaving many ways to find one. These counts alone cannot tell us the player distribution. They also make a fixed percentage of eligible titles per tier a poor model of this sample.

The public evidence leaves the exact corpus, thresholds, model, tie-breaking process, typo distance and choice of which other answers to surface unresolved. A plausible implementation would store aliases and a tier with each canonical answer, then sample examples from the eligible tier after a turn. The author confirms the editorial selection of the top pick. The sampling method for other examples is an inference.

## How Catnection handles an open-ended game

1. **Spelling.** Search completions come from the current article and Wikipedia prefix results. The typed text must match a name, prefix or relevant link label, or come within one edit of a name of at least five characters. A suggestion fills the box. The player submits the guess separately. The ranker has no access to the destination or sample solutions.
2. **Evidence.** The referee checks the actual pair. An aside may support an intermediate stop. A finish needs stronger evidence. The route library never awards a connection. If a browser already offers a local language model, a review of a weak match can flag a possible change of meaning. It cannot supply a fact or make a rejected link count. When the only match for an ambiguous name is a weak reverse reference, the player can clarify the meaning without spending a life. Evidence from two articles shows both sources.
3. **Surprise.** Each photo starts at 50. A defining trait costs 29, an opening mention costs 24 and a frequently repeated subject costs 14. Only one of those deductions applies. Related topics, everyday words, geographic regions and a more specific form of the same term can also lower the score. Strong evidence of an unexpected use or a particular detail earns 12. A distinctive connection can earn up to 10 more for different subject matter, up to 15 for progress toward the goal and 7 for a change from the previous topic. Only distinctive moves qualify for the readership adjustment, from zero to six points based on median daily Wikipedia views over 30 days, or three when unavailable. The game estimates surprise from the articles. It doesn't measure how often other players make that guess.
4. **Score.** Each move stays between 10 and 100. A win earns 70% of the mean plus 30% of the best move, with a five-point bonus for one to five photos. Round once and cap at 100. A direct finish earns 10. Open the score explanation to see every adjustment on new moves. Scores from saved games stand. The recap highlights a move when it earns at least 70 points.
5. **Discovery.** Each scheduled pair has a cat’s pick from a tested example route. The fact is written for that particular discovery and links to its source. Players who went another way can use the neighbouring photos and initial letters to guess it. Finding the pick has no effect on points.
6. **Other routes.** Daily and Random puzzles have sample routes. The viewer reads the relevant articles together and checks each step using the game referee. If the player already found the only example, it searches for another route. The wider search samples articles linked from and linking to the endpoints. It scores candidate paths using the cost of each hop, position in the article, repetition and feedback from links in both directions. It favours short paths with different middle stops. That search can return different examples each time.

### Why these distinctions matter

A character’s appearance can be obvious even if only the character article describes it. The scorer checks the actual quotation, including linked synonyms and characteristic features. A year or an era can also appear in many unrelated articles. A passing reference to when something happened cannot finish the route on its own, even when the two pages share many links. A separate, direct explanation can still qualify.


A page with few readers can describe a very ordinary thing. A reverse definition between ordinary nouns, such as Food → Ingredient, counts as a close relationship even when the second page gets little traffic. A list ending in “and other ingredients” supplies weak evidence for a finish. A specific ingredient such as cheese can still complete the trip to Pizza.

Someone who knows the name of the violinist aboard Titanic has found a real connection. A mention of the instrument is corroborated by the occupation given in both the article description and opening sentence. A reference to a prop during an accident on a film set offers much weaker evidence. The names of the articles in these examples do not appear in the scoring rules.

## Balancing a week of play

Use the shortest tested example for each Daily pair as a rough guide to difficulty. Count only the photos a player has to add. Keep one or two photo puzzles apart and leave a gap between puzzles with four or five photos. Check every seven-day stretch, including the end of the calendar, for repeated subjects. Keep published dates stable when editing examples. A strong shortcut still counts even when it beats every example.

Timed rounds allow two to five photos based on the shortest eligible example. Custom pairs without an example get four. The limit stays fixed in a saved round. Earlier saves keep their original rules. When one slot remains, a photo that connects only the first side costs a kitten and leaves the line intact for a retake. In sprints it fills the last slot and ends the game.

On some short puzzles the cat takes one shortcut. The game shows the word before play, offers three photos and excludes the word from suggestions. Only use this rule if a second playtested route avoids the word and fits in three photos. The article check follows redirects, so guessing the same word under an alias is free too. Peace mode removes both restrictions. Keep alternate lines in `src/alternates.js` so they never change the order of the calendar or the Random deck. Wikipedia can change after a playtest, so the route viewer checks each line again.

Players get the first chance to find their own direction. After a miss, a timeout or three photos, they can ask for a clue from their current article. On the last kitten or final photo, a second question suggests a way to think backwards from the destination. Write each question with a tested final connection in mind. It should leave the player to figure out how to get there. Neither clue changes the score, the evidence rules or the clock. Timed sprints skip both.

## How to test a change

Run `npm test` for offline checks. Run `node scripts/replay.mjs` for a slower review of the 109 intended transitions. Compare the proof, the selected meaning and the final decision separately. An earlier rejection should not hide a later regression. Also play whole routes in order, including auto-finishes, misfires, retries and games with no sample solution.

A successful replay checks technical playability. To measure return play or how satisfying a reveal feels, use feedback from real players. Never present a Wikipedia-based score as a player percentile.
