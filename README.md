# Family Trip Mystery · Where do we stay?

A puzzle game built for phones. Eight clues lead to where all 4 families are staying in Mysuru, and wrong answers lead to dead ends.
It's plain HTML, CSS and JavaScript, with no framework and no build step.

## Try it on your computer

Open `index.html` in Chrome or Safari. You need internet, because the villa photos load from Airbnb.

To see it the way a phone would, open DevTools, turn on the device toolbar (Ctrl/Cmd + Shift + M) and pick an iPhone or Pixel.

The game saves progress in the browser. To play again from the start, tap **Start over** twice, or tap **Play again** on the last screen.

## Publish on GitHub Pages

1. Create a **public** repo with a neutral name, such as `family-trip-mystery`. A free GitHub account can only publish Pages from a public repo.
   Keep the villa's name and area out of the repo name, the description and the commit messages.
2. Commit everything in this folder **except `_private/`**. `.gitignore` already leaves it out. Run `git status` before your first commit to check.
3. Go to **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.
4. After a minute or two the game is live at `https://<username>.github.io/<repo>/`.
5. WhatsApp link previews need a full image address. In `index.html`, change the `og:image` line to
   `https://<username>.github.io/<repo>/assets/og.jpg`, then push again.

## Keeping the answer secret

- `_private/story.source.mjs` holds every clue and answer in plain text, so **never commit it**.
- The page reads a scrambled copy of it, `js/story-data.js`. None of the public files spell out the villa's name.
- The page title, the link preview and the **Share my result** text don't name the villa either.

## Changing a clue

1. Edit `_private/story.source.mjs`. You need Node 18 or later for the next step.
2. Run `node _private/build-story.mjs`. This rewrites `js/story-data.js`.
3. Commit only `js/story-data.js`.

If you add, remove or reorder clues, increase `version` in the story file. Games that are already saved on people's phones then restart cleanly.

## What's in the folder

| Path | What it is |
|---|---|
| `index.html` | The page |
| `css/style.css` | Layout and look, matched to the teaser posters |
| `css/fonts.css` | Kalam and Bree Serif, embedded so the page works when opened as a local file (SIL Open Font License) |
| `js/game.js` | Game logic: clues, dead ends, tiles, saved progress, final reveal |
| `js/story-data.js` | All game text, scrambled (generated) |
| `assets/` | Illustrations cut from the two teaser posters, the icons and `og.jpg` (link preview) |
| `_private/` | The plain-text story file and the script that scrambles it. **Not for the repo.** |

## Good to know

- The listing photos aren't copied into the repo. They load from Airbnb's image server. If the host changes the listing photos, update the file names under `photos` in the story file.
- Without internet the game still works, but each photo shows "This photo needs internet".
- Each phone keeps its own progress, time, dead ends and hints, so everyone can play on their own phone and compare screenshots.
