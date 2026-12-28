# Capture engine

## Supported definition

The default page mode captures the current browser viewport width from horizontal position zero and the complete normal document height. The popup can switch to internal mode, which captures the largest fully visible vertical scrollable area inside the page. It does not stitch horizontally or combine multiple nested roots.

## Sequence

1. Measure document height using maximums across document root and body properties.
2. In page mode, capture the document only when the viewport can actually scroll. When the root clips scrolling (`overflow: hidden`), a body that is itself the scroll container is treated as the internal root, a page with only an inner scroll area keeps the visible-area fallback and its explicit retry action, and a clipped or short page is captured as one viewport. In internal mode, select the largest sizeable scrollable area — including the body itself — and require its capture rectangle to remain fully visible.
3. Snapshot page state and add temporary capture styles for instant scrolling, paused animation/transition behavior, hidden carets, and scrollbar suppression. The scrollbar gutter is measured before the styles apply and compensated with body padding. Frame invalidation only counts scrolls of the captured root; unrelated scrolling elements do not abort the capture.
4. Generate deterministic CSS scroll positions ending at `documentHeight - viewportHeight` for the selected page or internal scroll root.
5. For each position, validate active window/tab/URL, scroll, wait for two animation frames and paint stabilization, then wait for the 600 ms capture interval.
6. Capture the visible tab and decode the PNG locally. Internal mode crops the selected root rectangle from each full viewport bitmap.
7. Derive actual capture scale from the first bitmap. Place later bitmaps at actual returned scroll positions and crop the overlap.
8. Re-measure bounded document growth. Stop at 125% of initial height and warn if a page continues expanding. The next section is derived from the content already captured, so growth only adds new sections.
9. Encode one PNG Blob, restore the page, then route that same Blob to copy, save, and/or editor storage.

## Fixed and sticky behavior

Top fixed/sticky elements appear in the first relevant section, bottom fixed/sticky elements in the final relevant section, and floating fixed elements once. Visibility changes are recorded per element and restored. This is best effort: closed Shadow DOM, cross-origin frames, highly dynamic layouts, and unusual transforms remain known edge cases.

## Safety limits

The stitcher estimates `pixelWidth × pixelHeight × 4` and uses a conservative 512 MiB combined allocation budget, 100 million pixels, 32,768 pixel width, and 100,000 pixel height. Because the budget is tested against twice the raw memory (canvas plus encoder copy), the practical ceiling is about 64 million pixels at 4 bytes per pixel. It checks actual canvas dimensions, image decode, context allocation, growth reallocations, and `toBlob()` results. It never silently downsizes or crops an over-limit screenshot.
