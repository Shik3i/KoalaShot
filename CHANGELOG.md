# Changelog

All notable user-visible changes are documented here. KoalaShot uses semantic versioning.

## [0.6.4] - 2026-12-28

- Keep the captured page layout stable: the scrollbar gutter is now measured before scrollbars are hidden, and clipped layouts (`html, body { overflow: hidden }`) or a body that scrolls itself no longer fail with "scroll-stalled". Unrelated scrolling elements (carousels, chat panes, code fields) no longer cancel a capture that is already in progress.
- Allocate the stitch canvas at the height the page actually needs and grow it only when the page grows, so pages near the memory limit can be captured instead of being rejected up front. Late page growth only captures the new sections instead of repeating earlier ones.
- The visible-area retry buttons no longer change the saved Capture area, "Capture again" shows one action group at a time, and keyboard focus moves to the result actions after a capture.
- Editor: Clear all and Delete discard an unfinished text edit instead of letting it reappear in the next export; shortcuts keep working after using a slider or colour input; Escape in the filename field leaves pending crop and selection alone; crop size readouts match the exported PNG; the drawing overlay covers only the screenshot, so scrollbars stay usable and clicks beside the image no longer create invisible annotations; a second finger or pen no longer interrupts the active gesture; a failed draft cleanup no longer prevents opening a readable capture.
- Tooltips no longer swallow the first Escape in the text dialog. Hard-coded English error messages moved to the message catalog.
- Hardened the extension content security policy (default-src, connect-src, style-src, img-src, frame-src, base-uri). The source gate now rejects DOM sinks (innerHTML, insertAdjacentHTML, document.write, srcdoc) and inline event handlers, and requires every runtime module.
- AMO validation runs through a pinned addons-linter toolchain with its own lockfile (`tools/amo-linter`). Release builds use the same Node 22 as CI, Python 3.13 is pinned, and CodeQL also analyses the Python build scripts.
- Accessibility checks now cover contrast of text, muted, accent and danger colours on every surface in both themes, accessible names for all controls, heading structure and live status regions; keyboard focus after capture is verified in the browser regression suite.

## [0.6.2] - 2026-09-10

- Capture visible areas directly through the browser without injecting or scrolling. When scrolling access is blocked, retain a usable visible screenshot if the browser permits it, with an accurate explanation.
- Disable private-window capture explicitly because the editor stores temporary originals and drafts locally without a separate private store.
- Validate shipping manifest assets, localized metadata, minimal permissions, browser separation and executable policy during builds and downloaded-release verification. Reject development payloads.
- Exercise real Chrome action activation, activeTab permission, capture/editor opening and protected-page screenshots with the unmodified production ZIP.
- Refresh English submission instructions and screenshots, and fail verification when the store packet references a different release version.

## [0.6.1] - 2026-09-09

- Fix Chrome Web Store ZIP uploads by removing the development-only manifest `key`. Keep the stable test identity exclusively in isolated browser-test profiles.
- Reject development keys during builds, source/archive validation and downloaded-release verification, including packages with otherwise valid checksums.
- Update ESLint, checkout, setup-node, setup-python and both CodeQL actions. Group future CodeQL updates so initialization and analysis cannot drift to incompatible versions.

## [0.6.0] - 2026-09-09

- Add a visible-area capture mode. When a page only scrolls inside an embedded area, Full page now captures the visible area without scrolling and offers a direct action to capture the full scrollable area.
- Keep completed screenshots available when opening the editor fails, with clear recovery actions for editing, copying and saving. Explain capture modes and failures where users need them.
- Apply pending text and crop edits when exporting or changing tools, preserve text while switching annotations, and allow conflicting drafts with pending text to be kept as separate copies.
- Centralize extension interface and error messages in an English catalog prepared for future translations. Add keyboard-accessible tooltips throughout the popup and editor, and clarify the English help pages.
- Add browser regression coverage for visible capture pixels, recovery actions, tooltips, popup layout, non-English browser settings and pending-edit workflows.

## [0.5.4] - 2026-09-08

- Correct the Legal link to https://koalastuff.net/legal in the popup, editor, website and store submission instructions.

## [0.5.3] - 2026-09-08

- Replace the detailed mascot with a camera-first icon across the toolbar, editor, website and store artwork. Keep small toolbar icons large and use separate padding for the 128px store icon.
- Clarify local screenshot processing, temporary storage, clipboard/download boundaries, support messages and Chrome Web Store Limited Use in the privacy policy.
- Prepare English and German listing copy, permission explanations, reviewer instructions and five reproducible store images for each browser using actual product captures.

## [0.5.2] - 2026-09-08

- Resolve release drafts through the authenticated release list and verify the pinned numeric release ID. The tag-name endpoint does not expose unpublished drafts. Publication now requires an explicit `--publish`; the default verification mode is read-only.
- Includes the changes below. v0.5.1 remains an unpublished draft after its final verification stopped at the unavailable tag-name endpoint.

## [0.5.1] - 2026-09-08

- Preserve the annotated tag object during release checkout and run ordinary CI/CodeQL on branches and PRs, avoiding duplicate tag jobs racing the release preflight. Tag releases still run their own complete browser and package verification.
- Wait for Chrome's initial document before creating test tabs, and use its assigned debug port to avoid startup and stale-port races in browser verification.
- Includes the v0.5.0 changes below. The v0.5.0 tag was not published as a GitHub release because its preflight stopped before creating assets.

## [0.5.0] - 2026-09-08

- Require annotated release tags on verified main, publish only after downloading and verifying draft assets and provenance, and include a portable static-website ZIP and checksums.
- Add website help, a custom 404, actual editor imagery, store-state browser tests, and a read-only acceptance probe for manual deployments. Refresh Chrome/Firefox store screenshots and listing text.

- Separate capture-and-copy, capture-and-save and capture-and-edit. Migrate the legacy automatic-editor option, preserve completed captures on failure, and show cancellation only during capture.
- Coordinate screenshot rate limits across extension pages; verify live frame geometry, scroll revisions and session liveness around every screenshot. Keep the page watchdog beyond the screenshot timeout.
- Save drafts with atomic revisions. Pause conflicting editors, offer separate copies without extending retention, and refuse damaged drafts instead of silently removing annotations.
- Require applying or discarding pending text/crop before export. Make Undo discard a pending edit first; preserve native control keys and enable command shortcuts from the toolbar.
- Add shape resize handles, duplication, custom PNG filenames, marker size and effect strength. Keep Fit active across resizing and limit style edits to the selected annotation in Select.
- Rework popup, editor and landing footers, responsive toolbars and keyboard help. Correct privacy/storage explanations and link the central KoalaStuff legal notice.
- Share official store metadata between extension packages and landing output. Generate per-browser review links and static install links that survive a failed metadata fetch.

## [0.4.0] - 2026-09-07

- Add Capture & edit as the primary action, a completed capture preview, reusable output actions, and direct Help/Privacy links.
- Apply opaque redaction last in both preview and export; round its coverage outward. Effects cannot restore pixels underneath a redaction.
- Reject stale exports if the document changed during encoding. Invalidate other editor tabs when their original is discarded; reject orphan draft writes atomically.
- Keep document and internal scroll targets separate, reject unsuitable internal roots, unstick sticky content without hiding later headings, and restore original page styles.
- Bound capture time, detect scroll stalls, shrinking pages and stitch gaps, honor late cancellation, and carry horizontal truncation warnings into the editor.
- Share immutable history snapshots and cap history retention. Render actual blur/pixelation previews with a bounded cache. Preserve native keyboard behavior on controls.
- Store source origin instead of the full URL; document original PNG, metadata, draft journal, expiry and deletion behavior.
- Improve landing contrast, mobile gutters, image payload and PNG social card; activate install links only for configured official store URLs.
- Require both browser flows before tag publication and compare every ZIP entry against source. Add negative packaging tests and audit regression coverage.

The original audit and follow-up evidence are in `docs/audits/2026-09-07/`. Store upload and website deployment have not been performed for this candidate.

## [0.3.2] - 2026-08-25

### Added

- Original KoalaShot mascot artwork and a product-focused responsive landing-page hero.
- Matching flat 2D favicon and regenerated Chrome/Firefox extension icons at every packaged size.
- Security policy, contribution guide, store-listing packet, release checklist, Dependabot configuration, and CodeQL workflow.
- Keyboard-operable annotation creation, selection, movement, and deletion with an accessible annotation list.
- Chrome and Firefox CI browser jobs covering full success and clipboard-denial flows.

### Changed

- Release documentation now distinguishes source readiness, store submission, publication, and deployment.
- Editor storage documentation now matches the split immutable capture store, lightweight draft store, and tab-scoped reload journal.
- Dark-mode primary button colors now meet WCAG AA contrast with white text.
- Temporary editor records are rejected and removed on expired reads, pruned at startup, and deleted at the 24-hour deadline while an editor remains open.
- Release automation now runs the real Chrome and Firefox browser matrix before publishing artifacts.

### Fixed

- Cancelling while a content-script request is pending now rejects immediately instead of waiting for the request timeout.

## [0.3.1] - 2026-08-20

### Added

- Internal vertical scroll-root capture with a persistent popup selector.
- Ellipse, Pixelate, Blur, numbered Marker, Crop, responsive editor layout, and local draft restoration.
- Exact-PNG download fallback after clipboard permission denial or write failure.
- Deterministic release archives, strict validation, cross-browser automation, and immutable tag-driven release automation.

### Security

- Opaque Redact remains separate from cosmetic Pixelate and Blur.
- Extension permissions remain limited to `activeTab`, `scripting`, `storage`, and optional `clipboardWrite`.

## [0.3.0] - 2026-08-19

- Initial public capture, clipboard, download, local editor, privacy page, and landing-page release.

[0.3.2]: https://github.com/Shik3i/KoalaShot/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/Shik3i/KoalaShot/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/Shik3i/KoalaShot/releases/tag/v0.3.0

[0.4.0]: https://github.com/Shik3i/KoalaShot/compare/v0.3.3...v0.4.0
