# Mind Map Embed

Shows any note, or one section of it, as a live mind map inside another note. You keep writing ordinary Markdown. Headings and list items become the map.

![A note about a garden drawn as a mind map](images/map-in-a-note.png)

## A map inside a note

Run the command **Insert the map of a note** and pick a note, or write the block yourself:

````
```mind-map-embed
[[Garden plan#Summer]]
levels: 2
```
````

| Line | Meaning |
|---|---|
| `[[Note]]` | The note to show. Leave it out to show the note the block is in. |
| `[[Note#Heading]]` | Only the section under this heading. |
| `levels: 2` | How many levels below the title are shown at first (1 to 20). |
| `height: 300` | Greatest height in pixels (100 to 3000). |
| `lists: no` | Headings only, without list items. |

The map changes when the note it shows is saved. What you folded stays folded.

## A map in its own tab

Use the ribbon icon, the command **Open this note as a map**, or the menu of a file. The map follows the note you work on. The pin button keeps it on one note.

![A note on the left and its map in a tab on the right](images/map-in-a-tab.png)

## Using the map

- Click a box to go to its line in the note. Ctrl or Cmd and click opens a new tab.
- Click the circle beside a box to fold or unfold it. The number says how many boxes are hidden.
- Drag to move. Ctrl or Cmd and the wheel zooms, on a touch screen two fingers do. In a note, the plain wheel scrolls the note as usual.
- Arrow keys move between boxes, space folds, Enter opens the line.
- The save button writes the map as SVG or PNG to your attachment folder, as it is folded at that moment.

## What it does not do

- You cannot edit the note in the map.
- Callouts, quotes, tables, code, formulas and pictures are left out. Plain paragraphs are drawn only when a note has no headings and no lists.
- A short list item with a text on the line below it shows only the item. An item that your editor broke because the line was full is shown as one text.
- A box shows at most 300 characters.
- A very large note opens with fewer levels, so that about 400 boxes are drawn at first.

## Privacy

No network use, no account, no tracking. The plugin reads the notes you show. It writes only the pictures you save, the blocks you insert and its own settings.

## Made by an AI

The code and this text were written by an AI (Claude) for the owner of this repository. The tests are in `test/`.

Tested in Obsidian 1.15.1 on Windows, with its phone layout imitated there. Not yet tried on a real phone, on a Mac or Linux, or in older versions. For 1.7.4 and 1.12.7 the calls, icons and colours the plugin uses were only looked up in the code of the app.

## Build

`npm ci --ignore-scripts`, then `npm run build`. Tests: `npm test`. The second part needs a Chromium; give its path in the variable `CHROMIUM`. It runs against a small stand-in for the app, `test/obsidian-mock.js`. On Windows `node test/real.mjs DIR` plays the scenes in the real app, unpacked in `DIR/app`.

MIT licence.
