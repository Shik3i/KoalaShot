import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function relativeLuminance(hex) {
  const channels = hex.slice(1).match(/../g).map((part) => Number.parseInt(part, 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground, background) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test("actual light/dark primary button colors, including hover, meet WCAG AA", () => {
  for (const file of ["landing/styles.css", "extension/popup/popup.css", "extension/editor/editor.css"]) {
    const css = readFileSync(resolve(ROOT, file), "utf8");
    const colors = [...css.matchAll(/--button-primary(?:-hover)?:\s*(#[0-9a-f]{6})/gi)];
    assert.equal(colors.length, 4, `${file} must define normal/hover colors in both themes`);
    assert.match(css, /\.button-primary\s*\{[^}]*color:\s*#fff\s*;/);
    for (const [, background] of colors) {
      assert.ok(contrastRatio("#ffffff", background) >= 4.5, `${file}: ${background} is below 4.5:1`);
    }
  }
});

test("editor exposes a keyboard-operable annotation surface and selection list", () => {
  const html = readFileSync(resolve(ROOT, "extension/editor/editor.html"), "utf8");
  assert.match(html, /id="interaction-canvas"[^>]*tabindex="0"[^>]*role="application"/);
  assert.match(html, /aria-describedby="editor-keyboard-help"/);
  assert.match(html, /id="annotation-list"/);
  assert.match(html, /arrow keys move the selection/i);
});


test("all text, muted, accent and danger colors meet WCAG AA on their surfaces in both themes", () => {
  for (const file of ["landing/styles.css", "extension/popup/popup.css", "extension/editor/editor.css"]) {
    const css = readFileSync(resolve(ROOT, file), "utf8");
    const blocks = [];
    const light = css.match(/:root\s*\{([^}]*)\}/);
    blocks.push(["light", light ? light[1] : ""]);
    const darkIndex = css.search(/prefers-color-scheme:\s*dark/);
    if (darkIndex >= 0) {
      const dark = css.slice(darkIndex).match(/\{([^}]*)\}/);
      blocks.push(["dark", dark ? dark[1] : ""]);
    }
    for (const [theme, block] of blocks) {
      const colors = Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
      for (const foreground of ["text", "muted", "accent", "danger"]) {
        for (const background of ["bg", "surface", "surface-muted"]) {
          if (!colors[foreground] || !colors[background]) continue;
          const ratio = contrastRatio(colors[foreground], colors[background]);
          assert.ok(ratio >= 4.5, `${file} (${theme}): --${foreground} on --${background} is ${ratio.toFixed(2)}:1`);
        }
      }
    }
  }
});

test("interactive controls have accessible names and each page has one top-level heading", () => {
  const pages = ["extension/popup/popup.html", "extension/editor/editor.html", "landing/index.html",
    "landing/privacy/index.html", "landing/legal/index.html", "landing/help/index.html", "landing/404.html"];
  for (const file of pages) {
    const html = readFileSync(resolve(ROOT, file), "utf8");
    const labels = new Set([...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
    for (const match of html.matchAll(/<(button|input|select|textarea)\b([^>]*)>/gi)) {
      const attrs = match[2];
      if (/\b(title|aria-label|aria-labelledby)\s*=/.test(attrs)) continue;
      const id = attrs.match(/\bid="([^"]+)"/);
      assert.ok(id && labels.has(id[1]), `${file}: unnamed control ${match[0].slice(0, 90)}`);
    }
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    assert.equal(levels.filter((level) => level === 1).length, 1, `${file} needs exactly one h1`);
    for (let index = 1; index < levels.length; index += 1) {
      assert.ok(levels[index] <= levels[index - 1] + 1, `${file}: heading level jumps from h${levels[index - 1]} to h${levels[index]}`);
    }
  }
});

test("live status regions are announced", () => {
  for (const [file, id] of [["extension/popup/popup.html", "status"], ["extension/editor/editor.html", "status"], ["extension/editor/editor.html", "draft-status"]]) {
    const html = readFileSync(resolve(ROOT, file), "utf8");
    const match = html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`));
    assert.ok(match && /aria-live="polite"|role="status"/.test(match[0]), `${file}: #${id} must be a live status`);
  }
});
