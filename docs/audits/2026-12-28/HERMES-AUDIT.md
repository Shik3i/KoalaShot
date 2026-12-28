# Hermes audit — KoalaShot v0.6.3 (2026-12-28)

Three independent read-only passes over the extension at commit `59de540`:
capture pipeline (content/popup/stitcher), editor (model/history/export/drafts),
and popup/common/manifests/landing/build/CI. Already-fixed or explicitly accepted
items from `docs/audits/2026-09-07` and `docs/audits/2026-09-08` were excluded.
No files were changed. Related-but-unrelated observations are listed at the end.

## Verdict

No critical or high findings. 7 medium defects (two of them visible to users:
"Clear all" lets pending text reappear in the export; keyboard shortcuts die
after touching a slider), 23 low-severity items (robustness, CSP hardening,
build/CI hygiene, accessibility).

## Medium

### M1 — Scrollbar gutter is measured after the scrollbar is hidden (`capture-page.js:383-401`, stylesheet `270-271`)
`startSession` adds `.koalashot-capturing` (which sets `scrollbar-width: none`
and `::-webkit-scrollbar{display:none}`) before it reads
`gutter = innerWidth - root.clientWidth`; with the scrollbar already hidden the
gutter is 0, so the `body.padding-right` compensation never runs. Result on
classic-scrollbar systems: the page reflows ~15-17px wider during capture and
line breaks/heights differ from what the user saw. Measure before adding the
class (or via `scripting.insertCSS` timing), add a fixture with a classic
scrollbar asserting content width before/during/after capture.

### M2 — `measurePage` over-reports height for `overflow:hidden` / body-scroll layouts (`capture-page.js:73-134, 350-352, 440-443`)
`documentHeight` is the max of `scrollHeight`/`offsetHeight`/`clientHeight` of
root and body. With `html,body{height:100%;overflow:hidden}` body.scrollHeight
returns the clipped content height while `window.scrollTo` cannot move; the
controller then rejects the frame (`|actualY - requested| > 1`) and aborts with
"scroll-stalled". A body that is itself the scroll container
(`html{overflow:hidden} body{overflow:auto}`) is missed because
`findInternalScrollArea` only scans `body *`. Detect the effective scroll root
(including body itself), bound documentHeight by the reachable max scroll and
fall back to visible capture when `maxScrollY == 0`. Add fixtures for both
layouts.

### M3 — Any scroll event in the document bumps `frameRevision` (`capture-page.js:13-15`; `capture-controller.js:198-205, 325-342`)
`markFrameChange` listens on `document` and increments for scroll events of
every descendant plus `resize`. Auto-scrolling carousels, chat/log panes,
cursor-scrolled code fields or page-internal `scrollTo` calls therefore abort
with "The page moved or changed during the screenshot" although the captured
pixels are unchanged. Restrict invalidation to scroll events on window/document
and the capture root; keep the existing position/geometry comparisons.

### M4 — "Clear all" and "Delete" do not resolve pending text edits (`editor.js:741-749, 728-739`)
`clearAnnotations()` and `deleteSelected()` write straight to history without
`applyPendingEdits()`, unlike every other mutating command. A typed-but-unapplied
text annotation reappears on the next export (`commitText()` via
`applyPendingEdits()`): the PNG then contains text the user discarded with
"Clear all". Resolve or explicitly cancel the pending edit and report it in the
status line; regression test: type text, "Clear all", export → no text.

### M5 — Keyboard shortcuts stop working while a slider or colour input has focus (`editor.js:1118, 1124, 1127`)
The `typing` guard treats every `HTMLInputElement` as a text field, including
`type=range` (#stroke-width, #font-size, #marker-size, #effect-strength) and
`type=color` (#custom-color). After dragging a slider the focus stays there and
Ctrl/Cmd+Z, Ctrl/Cmd+D, Ctrl/Cmd+0, tool letters and Delete are ignored
(and Ctrl/Cmd+D reaches the browser). Restrict the guard to real text-entry
types; treat range/colour like buttons.

### M6 — Popup loses keyboard focus when the result replaces the action group (`popup.js:43-53, 55-66`)
`setPhase()` hides `#capture-actions` which contains the focused button; focus
falls back to `<body>` and nothing in `showResult()`/`deliver()` re-focuses.
Keyboard/screen-reader users restart tabbing at the top after every capture.
Move focus into the result group (e.g. `#edit-result-button` or a labelled
heading with `tabindex="-1"`) and restore it when returning to capture actions.

### M7 — Extension CSP only covers `script-src` and `object-src` (`manifests/chrome.json:28-30`, `firefox.json:39-41`; enforced by `scripts/manifest_policy.py:47`)
`default-src`, `connect-src`, `img-src`, `style-src`, `frame-src`, `base-uri`
are unrestricted, so `fetch()` to arbitrary hosts and remote images/stylesheets
are policy-allowed on extension pages. Harden to e.g.
`default-src 'self'; script-src 'self'; object-src 'none'; style-src 'self';
img-src 'self' blob:; connect-src 'self'; frame-src 'none'; base-uri 'none'`
(blob preview and editor image keep working) and update the equality check in
`manifest_policy.py`.

## Low

### Capture / popup
- **L1 Canvas always pre-allocated at 125% height** (`stitcher.js:137, 173-186`):
  wastes 25% of the drawing area for static pages and counts the reserve against
  the memory budget, halving usable page height (≈64 MP practical instead of the
  documented 100 MP). Allocate at target height and grow on demand; route the
  visible-only path through `captureVisibleArea` without a canvas round-trip.
- **L2 Fallback buttons persist the capture target** (`popup.js:148-167`):
  "Capture visible area instead" / "Capture the full scrollable area" fire the
  select's change event and save the new target permanently, although they are
  labelled as a one-off retry. Pass a target override to `runCapture` instead.
- **L3 Protocol validation exists twice** (`common/protocol.js` vs
  `capture-page.js:45-71`): only the unit test imports `protocol.js`; the
  injected content script re-implements the checks, so the tested contract can
  drift from the shipped code. Inject `protocol.js` (classic script namespace)
  or test the content-script copy against it.
- **L4 Suppression CSS lives only in a `<style>` element in the page DOM**
  (`capture-page.js:266-280, 383-391`): if a strict `style-src` blocks it,
  scrollbars stay visible and are captured / compensation misfires. Prefer
  `scripting.insertCSS` + `removeCSS` (permission already present); add a
  `style-src 'self'` fixture.
- **L5 Late page growth re-captures existing sections** (`capture-controller.js:313-317, 348-351`):
  after a positions rebuild the loop continues at the old `index`, re-scrolling
  and screenshotting every remaining position (each rejected by the stitcher at
  ~0.65-1.3 s each). Continue at the first not-yet-captured position.
- **L6 `findInternalScrollArea` scans the whole DOM on every capture start**
  (`capture-page.js:102-134, 346-349`): two layout queries per element even for
  `page`/`visible` targets whose result is discarded. Scan lazily/prefilter
  (`scrollHeight > clientHeight` first) and cache the result for the session.
- **L7 Dead/unwired bits**: `pruneExpiredCaptures()` failure aborts editor start
  (`editor.js:1393-1399, 1455-1458`) — wrap it in its own try/catch so a
  transient IndexedDB error cannot lock the user out of a readable capture.
- **L8 `showResult`/"Capture again" state overlap** (`popup.js:141-146`):
  result actions and the three start buttons are visible at the same time;
  model the state explicitly instead of toggling `hidden` on two groups.

### Editor
- **L9 Escape in foreign inputs discards pending edits** (`editor.js:1119-1123`):
  the Escape branch runs before the `typing` guard; pressing Escape in
  `#export-filename` throws away a pending crop selection and the selection.
  Handle Escape only on the canvas / text dialog.
- **L10 Tooltip overlay swallows the first Escape in the text dialog**
  (`common/ui.js:21-50`; duplicate finding from two passes): the capture listener
  on `document` calls `preventDefault()` + `stopPropagation()` when a tooltip is
  visible. `#text-input` has a `title`, so keyboard-opened text editing needs
  two Escape presses. Close the tooltip without stopping propagation (or don't
  tooltip text inputs on focus).
- **L11 `reducePoints` can return a single point** (`geometry.js:31-57`):
  `createAnnotation('pen', …)` then throws from `pointerMove` (`editor.js:676`),
  leaving `pointerOperation` stuck. Guarantee two points or guard the call.
- **L12 Crop readout differs from exported size by 1px** (`editor.js:154-158` vs
  `editor-export.js:29-41`): display rounds width/height, export rounds all four
  edges. Share one normalization helper.
- **L13 Overlay canvas covers gutter and scrollbars** (`editor.css:102-107`):
  clicks next to the image start annotations that are clipped from the export,
  and `.stage-scroll` scrollbars cannot be dragged. Clamp to
  `getStageImageRect()` or size the canvas to the image.
- **L14 Second pointer replaces an active gesture** (`editor.js:641-660`): no
  `pointerOperation` guard and no `isPrimary` check; a second finger/stylus
  pointer silently discards the first gesture.

### Common / build / CI / a11y
- **L15 Source policy gate lacks DOM-sink rules** (`scripts/validate.py:111-130`):
  no rejection of `innerHTML`, `insertAdjacentHTML`, `document.write`, `srcdoc`
  or inline `on*` handlers. Current tree is clean (grep = 0), but a regression
  would pass the gate.
- **L16 Required-file lists are incomplete** (`scripts/validate.py:84-106`,
  `scripts/build.py:38-57`): shared/injected modules (`common/locale.js`,
  `ui.js`, `protocol.js`, `editor/geometry.js`, …, `landing/help/index.html`,
  `landing/404.html`) are not required, so deleting one passes `npm test` and
  only fails in the browser jobs.
- **L17 `addons-linter` fetched via `npx --yes` from the registry at test time**
  (`scripts/verify.mjs:21`): not integrity-pinned by the lockfile and makes the
  release gate network-dependent. Add it as a devDependency.
- **L18 Release builds with Node 24, CI matrix tests 20/22**
  (`.github/workflows/release.yml:107`, `ci.yml:16`): published archives are
  built on an untested Node major. Pin one version everywhere.
- **L19 Python `3.x` unpinned** (`ci.yml:28`, `release.yml:62,113`) while
  `build.py` promises deterministic archives: deflate bytes depend on the
  zlib version. Pin Python for build/release.
- **L20 CodeQL covers only `javascript-typescript`** (`codeql.yml:24`):
  Python build/validation scripts that enforce manifest policy and release
  checksums are not analysed.
- **L21 Hardcoded English messages bypass the i18n catalog**
  (`editor/history.js:89`, `editor/resize.js:11`): the history message already
  exists in `locale.js:272`. Use `t()` and add the missing key.
- **L22 Accessibility test is minimal** (`tests/unit/accessibility.test.js:21-39`):
  only colour variables and three regexes; no label/aria/focus/heading checks
  for popup, editor and landing.
- **L23 External legal link unchecked** (`landing/index.html:89` and footers):
  all footers link `https://koalastuff.net/legal` while a local `/legal/` page ships;
  the deployment check only asserts the href string. Verify the endpoint once or
  point to the local route.

## Smaller observations (no separate finding)
- Dead kinds `sticky-top`/`sticky-bottom` in `capture-page.js:257-259` vs
  `classifyPositionedElement` (`209-221`).
- `browser-api.js:102-107` updates `lastScreenshotAt` even when `beforeCapture`
  aborts without consuming screenshot quota.
- `captureVisibleArea` decodes base64 via `Uint8Array.from(charCodeAt)` instead
  of `fetch(dataUrl).blob()` (`capture-controller.js:404`).
- Documented 100 MP limit is effectively ~64 MP due to the `bytes*2` budget test
  (`stitcher.js:174-179`).
- `docs/ARCHITECTURE.md` says only `page`/`internal` are persisted; `visible` is
  saved too (`settings.js:10`, `popup.js:160`).
- Unused: `_locales/en/messages.json` `privacyNotice`, `browser-api.js:168
  getMessage`, `constants.js:3 STORE_NAME`, dead migration field
  `openEditorAfterCapture` (still rewritten on popup start, `popup.js:181`).
- `validateAnnotation` does not enforce unique IDs (only reachable via tampered
  drafts); `pagehide` cleanup has no `pageshow` counterpart (bfcache return on
  extension pages not verified).
