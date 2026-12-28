import test from "node:test";
import assert from "node:assert/strict";
import {
  createAnnotation,
  moveAnnotation,
  tryValidateAnnotations,
  tryValidateCrop,
  validateAnnotation,
} from "../../extension/editor/annotation-model.js";
import {
  annotationBounds,
  arrowheadGeometry,
  distanceToSegment,
  hitTestAnnotation,
  imagePointFromClient,
  normalizeRectangle,
  reducePoints,
  textBounds,
} from "../../extension/editor/geometry.js";
import { AnnotationHistory, DocumentHistory } from "../../extension/editor/history.js";

function fixedId() {
  return "12345678-1234-4234-8234-123456789012";
}

test("validates explicit annotation schemas and rejects arbitrary objects", () => {
  const line = { id: fixedId(), type: "line", startX: 1, startY: 2, endX: 50, endY: 60, color: "#287a4a", strokeWidth: 6 };
  assert.equal(validateAnnotation(line), true);
  assert.throws(() => validateAnnotation({ ...line, type: "unknown" }));
  assert.equal(tryValidateAnnotations([line, { nope: true }]).valid, false);
});

test("validates v0.3 editor tools and crop state", () => {
  const ellipse = createAnnotation("ellipse", { x: 1, y: 2, width: 30, height: 20 }, { color: "#287a4a", strokeWidth: 4 });
  const pixelate = createAnnotation("pixelate", { x: 4, y: 5, width: 30, height: 20 }, { color: "#287a4a" });
  const blur = createAnnotation("blur", { x: 8, y: 9, width: 30, height: 20 }, { color: "#287a4a" });
  const marker = createAnnotation("marker", { x: 15, y: 16, radius: 18 }, { color: "#287a4a", strokeWidth: 3, number: 1 });
  assert.equal(tryValidateAnnotations([ellipse, pixelate, blur, marker]).valid, true);
  assert.equal(tryValidateCrop({ x: 10, y: 20, width: 100, height: 80 }).valid, true);
  assert.equal(tryValidateCrop({ x: 10, y: 20, width: 0, height: 80 }).valid, false);
});

test("moves annotations without changing their logical coordinate system", () => {
  const arrow = createAnnotation("arrow", { startX: 10, startY: 20, endX: 40, endY: 50 }, { color: "#e53935", strokeWidth: 4 });
  const moved = moveAnnotation(arrow, 100, -5);
  assert.deepEqual([moved.startX, moved.startY, moved.endX, moved.endY], [110, 15, 140, 45]);
});

test("normalizes rectangles and reduces redundant pen points", () => {
  assert.deepEqual(normalizeRectangle({ x: 80, y: 70 }, { x: 10, y: 20 }), { x: 10, y: 20, width: 70, height: 50 });
  const points = Array.from({ length: 100 }, (_, index) => ({ x: index * 0.1, y: index * 0.1 }));
  assert.ok(reducePoints(points, 1).length < points.length);
  assert.ok(reducePoints(points, 0, 12).length <= 12);
});

test("centralizes screen-to-image coordinates and keeps zoom out of the model", () => {
  assert.deepEqual(imagePointFromClient({ clientX: 250, clientY: 180, viewportRect: { left: 50, top: 30 }, scrollLeft: 0, scrollTop: 0, zoom: 2 }), { x: 100, y: 75 });
});

test("provides shared arrow geometry and zoom-aware hit testing", () => {
  const head = arrowheadGeometry({ x: 0, y: 0 }, { x: 100, y: 0 }, 6);
  assert.equal(head.tip.x, 100);
  const line = createAnnotation("line", { startX: 0, startY: 0, endX: 100, endY: 0 }, { color: "#111111", strokeWidth: 4 });
  assert.equal(hitTestAnnotation(line, { x: 50, y: 4 }, 2), true);
  assert.equal(distanceToSegment({ x: 50, y: 20 }, { x: 0, y: 0 }, { x: 100, y: 0 }), 20);
});

test("calculates text bounds and annotation bounds", () => {
  const text = createAnnotation("text", { x: 20, y: 30 }, { text: "one\ntwo", color: "#111111", fontSize: 20 });
  assert.equal(textBounds(text).height, 50);
  assert.ok(annotationBounds(text).width > 0);
});

test("history groups changes, bounds entries, and invalidates redo", () => {
  const history = new AnnotationHistory([], { limit: 2 });
  history.apply("one", [{ id: fixedId(), type: "redact", x: 0, y: 0, width: 10, height: 10, color: "#111111" }]);
  history.apply("two", []);
  assert.equal(history.canUndo, true);
  history.undo();
  assert.equal(history.canRedo, true);
  history.apply("three", []);
  assert.equal(history.canRedo, false);
});

test("document history undoes annotations and crop as one state", () => {
  const history = new DocumentHistory({ annotations: [], crop: null });
  history.apply("crop", { annotations: [], crop: { x: 2, y: 3, width: 40, height: 50 } });
  assert.deepEqual(history.getState().crop, { x: 2, y: 3, width: 40, height: 50 });
  history.undo();
  assert.equal(history.getState().crop, null);
  history.redo();
  assert.deepEqual(history.getState().crop, { x: 2, y: 3, width: 40, height: 50 });
});

test("document snapshots share unchanged annotations without exposing mutable history", () => {
  const annotation = createAnnotation("redact", { x: 1, y: 2, width: 10, height: 10 }, { color: "#111111" });
  const history = new DocumentHistory({ annotations: [annotation], crop: null });
  const before = history.peekState();
  history.apply("crop", { ...before, crop: { x: 1, y: 1, width: 5, height: 5 } });
  assert.equal(history.peekState().annotations[0], before.annotations[0]);
  assert.throws(() => { before.annotations[0].x = 90; }, TypeError);
  const copy = history.getState(); copy.annotations[0].x = 40;
  assert.equal(history.peekState().annotations[0].x, 1);
  assert.equal(history.revision, 1);
  history.undo(); assert.equal(history.revision, 2);
});

test("document history also bounds retained state by bytes", () => {
  const history = new DocumentHistory({ annotations: [], crop: null }, { byteLimit: 200 });
  for (let x = 1; x < 20; x++) history.apply("crop", { annotations: [], crop: { x, y: 1, width: 5, height: 5 } });
  assert.equal(history.past.length, 1);
});



test("reducePoints never collapses a multi-point gesture to a single point", () => {
  const collapsed = reducePoints([{ x: 100, y: 100 }, { x: 100.4, y: 100.2 }, { x: 100, y: 100 }]);
  assert.equal(collapsed.length, 2);
  assert.notDeepEqual(collapsed[0], collapsed[1]);
  const stroke = createAnnotation("pen", { points: collapsed }, { color: "#287a4a", strokeWidth: 4 });
  assert.equal(stroke.type, "pen");
  assert.ok(stroke.points.length >= 2);
});
