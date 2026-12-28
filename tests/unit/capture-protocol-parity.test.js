import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// common/protocol.js is exported and unit-tested, while the injected content
// script re-implements the same checks (it must stay dependency-free). This
// parity test reads both copies so a contract change cannot drift silently.
const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const protocol = readFileSync(resolve(root, "extension/common/protocol.js"), "utf8");
const content = readFileSync(resolve(root, "extension/content/capture-page.js"), "utf8");

test("content script and shared protocol validate the same message contract", () => {
  for (const [label, source] of [["protocol.js", protocol], ["capture-page.js", content]]) {
    assert.match(source, /\/\^\[A-Za-z0-9-\]\{16,128\}\$\//, `${label}: session id pattern`);
    for (const type of ["start", "scroll", "restore", "ping"]) {
      assert.ok(source.includes(`"${type}"`), `${label}: message type ${type}`);
    }
    for (const target of ["page", "internal", "visible"]) {
      assert.ok(source.includes(`"${target}"`), `${label}: capture target ${target}`);
    }
    assert.ok(source.includes("100_000_000"), `${label}: requestedY upper bound`);
    assert.ok(source.includes("100_000"), `${label}: section count bound`);
  }
  assert.ok(protocol.includes("koalashot-capture:") && content.includes("koalashot-capture:"), "port prefix");
});
