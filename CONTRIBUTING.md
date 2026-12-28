# Contributing

For a bug, open an issue with the plugin's CSS rule and what you did. For a larger change, open an issue first, so we can
agree on it before you spend time.

## Set up

You need Node 26.15.1 or later, and Chrome or Chromium for the browser tests.

```sh
git clone https://github.com/isagi-y0ichi/pi-fiddle
cd pi-fiddle
npm ci --ignore-scripts
npm run check      # types, lint and Pi Roam's own plugin check
npm test           # the parts that need no page
npm run test:page  # in Chrome; CHROMIUM_BIN names another browser
```

`npm run format` fixes formatting. CI runs the same three commands.

To try your copy, install its folder into a running Pi Roam: `pi-roam plugin install .`. After you change `package.json`,
remove it and install it again.

## How it works

There is no build step. Pi Roam loads the source.

| File | What it does |
| --- | --- |
| `web.tsx` | the title bar button and the ⌘K command |
| `panel.tsx`, `sections.tsx`, `fields.tsx`, `layers.tsx` | the panel, its Design tab, its inputs, its Layers tab |
| `canvas.tsx`, `handles.tsx` | picking and moving on the page; what you pull on the box |
| `snap.ts` | what a moved element lines up with |
| `css.ts` | reads the page's stylesheets: which rule sets a value, and where |
| `live.ts` | shows edits, in a stylesheet of its own |
| `store.ts` | the edits, undo and redo, what was sent and whether it landed |
| `structure.ts` | text, order, copies and added elements |
| `values.ts` | reads and writes CSS values |
| `diff.ts`, `composer.ts` | the request's text; putting it in the chat |

An edit never touches the plugin's own stylesheet. It is an override that wins over the plugin's rules, so taking it off
gives back exactly what the code says.

If a new Pi Roam names its classes or stylesheets differently, `readClass` and `readPlugin` in `diff.ts` are the places to
fix.

## Pull requests

- Keep one change to a pull request.
- Add a test for a bug you fix. `snap.ts`, `values.ts` and `diff.ts` need no page, so test there where you can.
- Use Pi Roam's design tokens for the panel's own look, and check it in light and dark.
- Add a line to `CHANGELOG.md` when people using the plugin would notice.
- Don't copy code from other design tools unless its license allows it, and say where it is from.

Contributions are under the [MIT license](LICENSE).
