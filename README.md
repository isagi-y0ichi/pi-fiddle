# pi-fiddle

[![CI](https://github.com/isagi-y0ichi/pi-fiddle/actions/workflows/ci.yml/badge.svg)](https://github.com/isagi-y0ichi/pi-fiddle/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Design your [Pi Roam](https://github.com/earendil-works/pi/tree/main/apps/roam) plugins on the page itself, then hand the
agent the exact changes.

![Fixing a counter plugin by hand: pulling its corners, padding and gap, then sending the changes to the chat](docs/demo.gif)

Agents get a plugin's UI close. The last bit, "a little more padding, no, less", takes prompt after prompt. With
pi-fiddle you fix it by hand on the running plugin, and the agent gets a list like this:

```text
1. `.card` in `counter.module.css` (plugin counter): <section> "live Coffees today 9 Add one Everyone he"
   - border-radius: 0px → 22px; no rule of the plugin's sets it yet
   - padding-block: 8px → var(--semantic-dimension-space-padding-xxx-large) (32px)
```

It is early and changes often. Tested on Pi Roam 1.12.

## Install

You need Pi Roam 1.12 or later. On the Plugins page choose **Add plugin**, or run this while Pi Roam is running:

```sh
pi-roam plugin install git:github.com/isagi-y0ichi/pi-fiddle
```

To update it later: `pi-roam plugin update git:github.com/isagi-y0ichi/pi-fiddle`.

## Use it

1. Open a page that shows a plugin you installed.
2. Press the pen in the title bar, or run **pi-fiddle** from ⌘K.
3. Click anything in the plugin and change it, on the box itself or in the panel.
4. Press **Add to chat** and send the message.

Nothing in your code changes until the agent changes it. Pi Roam's own parts can't be picked; they keep working while you
design.

## What you can change

- **Layout**: display, flex and grid, columns, rows and areas, gaps, alignment, position, overflow
- **Size and space**: width, height, limits, padding, margin and radius, each side by itself
- **Text**: Pi Roam's text styles, size, weight, line height, tracking, case, the words themselves
- **Fill, stroke, effects**: color tokens or any color with opacity, gradients, borders by side, shadows, blur, glass,
  rotation, scale, transitions
- **States**: hover, focus, press, disabled, before and after, shown without having to hold them
- **Structure**: move a child of a flex or grid parent, duplicate, remove, add text or a box
- **Anything else**: type the CSS, or leave a note

![The panel beside a plugin, with a button picked and the changes so far listed](docs/panel.png)

### On the box itself

| Pull | What changes |
| --- | --- |
| A round dot inside a corner | radius; Alt: that corner alone |
| A blue pill inside an edge | that padding; Alt: both sides, Shift: all four |
| A red pill between children | the gap |
| An edge or a corner | size; Shift keeps the shape |
| Just outside a corner | turns it; Shift by 15° |
| The element | another place among its siblings; Alt: moves freely |

A pull lands on design tokens, or on a neighbor's size; hold ⌘ or Ctrl for any value.

A moved element snaps to the edges and centers around it, to the plugin's own middle, and to equal gaps. Red lines show
what it found. Hold ⌘ or Ctrl after you start to move past them, Esc to put it back. **View › Grid** is where it lands when
nothing lines up.

### More

- **One or all.** A change goes to the CSS rule, so it reaches every element that has it. Choose **Only this one** for one
  element. Shift-click picks several.
- **Copy look** and **Paste look** make one thing match another.
- **Measure.** Hold Alt and point at something else to see how far apart the two are.
- **Other widths.** **View** narrows the pane, so `@container` rules show, and slows or holds motion. It changes nothing.
- **For any agent.** Point at anything and press ⌘C to copy its rule, file, parents and how it looks now.
- **Checking.** After the agent applies the plugin, pi-fiddle compares the code with what you asked for. What landed is
  ticked off; the rest stays for **Send again**.
- **Going back.** **Sent** keeps the last 30, to edit again or to ask for the way back.

### Keys

| Key | What |
| --- | --- |
| ⌘C | copy what the element is, for an agent |
| ⌘A, ⌘D | all its siblings, duplicate |
| ⌘ and drag | a box around several |
| + − 0, ⌘ and scroll, Space and drag | zoom in, out, back; zoom; move the view |
| Shift+H, Shift+V, Shift+G | flip, grid on or off |
| ↑ ↓ in a field | next design token; Shift one unit, Alt a tenth |
| `*1.5`, `10+4`, `50%` in a field | arithmetic on the value, any unit |
| Enter, Shift+Enter, Tab | first child, parent, next beside it |
| Arrows | move among its siblings, or by a pixel where it is positioned; Alt: by a pixel always |
| T, R, O, L, Delete | add text, a box, a circle, a line; remove |
| C, B | note, browse |
| ⌘Z, ⌘⇧Z, Esc | undo, redo, let go |

Double-click text to type over it. Right-click has the rest.

## Limits

- Only plugins that style with CSS modules. Not inside iframes, and not canvas drawings.
- A live change shows at every width; the request says which `@container` rule to change.
- A picked image shows on the page, but its file has to be given to the agent.
- Text, order, copies, and changes to only one element last until the page is drawn anew, and whether they landed isn't
  checked.
- An element in normal flow can't be dragged to another place until its parent is flex or grid, nor a grid child placed
  by area: edit Areas.
- File and rule names are read from how Pi Roam 1.12 names classes, so a later version can break them
  ([where to fix it](CONTRIBUTING.md#how-it-works)).

## Privacy

It makes no network requests of its own. Edits and the sent list stay in your browser's storage. What **Add to chat**
writes goes to your agent when you send it, and includes some of the text of the elements you changed.

## Contributing

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Thanks

The idea owes a lot to [Design Mode](https://www.designmode.dev) and [React Grab](https://github.com/aidenybai/react-grab).
No code comes from either. This is a community plugin, not made or endorsed by Earendil Works.

## License

[MIT](LICENSE)
