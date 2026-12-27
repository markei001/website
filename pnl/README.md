# PNL

A daily profit and loss tracker with a monthly goal. Plain HTML, CSS and JavaScript, with nothing to build.

This repo is public, so **no amounts are stored in it**. Numbers are saved in the browser. If you turn on
sync, they also go to `pnl.json` in a separate private repo of yours.

- `core.js`: money, goals, totals and merging
- `sync.js`: reads and writes the private GitHub repo
- `app.js`: the page
- after changing a file, raise the `?v=` number in `index.html`, `app.js` and `sync.js` so browsers fetch it
- `qrcode.js`: qrcode-generator 2.0.4 (MIT licence), draws the code that connects another device
- `galaxy.js`: the moving background, using `three.min.js` (r128, MIT licence)

The look follows `../01-orbit`.

The starting goal plan (first month, amount, monthly increase) is `DEFAULT_GOAL` in `core.js`. You can
change it on the page with "Change goal".
