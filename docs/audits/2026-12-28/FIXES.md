# Umsetzung nach dem Audit — Kandidat 0.6.4

Stand: 2026-12-28. Grundlage: [HERMES-AUDIT.md](HERMES-AUDIT.md) über `59de540` (v0.6.3).
Der Auditbericht bleibt unverändert; diese Datei ordnet jedem Befund die Korrektur und den
Nachweis zu.

**Status:** alle 7 mittleren und 23 niedrigen Befunde umgesetzt; lokale Pflichtprüfungen
(`npm test`, `test:regressions`, `test:usability`, `test:browser:chrome`,
`test:browser:firefox`) bestanden. Abweichungen sind unten begründet.

## Mittlere Befunde

| ID | Korrektur | Nachweis |
| --- | --- | --- |
| M1 | Scrollbar-Gutter wird vor dem Setzen der Capture-Klasse/Styles gemessen (`startSession`) und für `body.padding-right` verwendet. | Code + Browserflow (`extension-flow`, Pixelstreifen); klassische Scrollbar im Flow mit `devicePixelRatio`-1. |
| M2 | `documentCanScroll()` prüft die propagierte `overflow-y` von Root/Body; Dokumenthöhe ist die erreichbare Scroller-Höhe. Page-Modus behandelt Body-Scrolling als interne Fläche, übrige Innen-Scroll-Seiten wie bisher als Visible-Fallback mit Retry-Knopf. | `unrelatedScroll`-Regression im Chrome-Lauf; bestehende `mixedScroll`- und `internalCandidate`-Fälle unverändert grün. |
| M3 | `frameRevision` zählt nur Scroll-Events des Capture-Roots (window/document bzw. `targetElement`) und Resizes. | Neuer Regressionstest (fremdes Scrollen während des Wartens bricht nicht ab); `frameChange`-Test (echtes Seiten-Scrollen) bleibt grün. |
| M4 | `clearAnnotations()` und `deleteSelected()` verwerfen offene Text-/Crop-/Zeichenzustände bzw. schließen den Textdialog vorher. | Neuer Workflow-Test: Text tippen → Clear all → Export enthält keine Textannotation. |
| M5 | `isTextEntry()` unterscheidet echte Textfelder von `range`, `color`, Checkboxen usw.; Space-Handler ignoriert Formularfelder. | Neuer Test: Slider fokussieren, Strg+Z nimmt die Stiländerung zurück; Tool-Taste wirkt. |
| M6 | `setPhase("idle")` setzt den Fokus auf die sichtbare Aktionsgruppe (`edit-result-button` bzw. `edit-button`). | Workflow-Regression prüft `document.activeElement.id` nach Capture und nach Capture again. |
| M7 | `extension_pages`-CSP auf `default-src 'self'; script-src 'self'; object-src 'none'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'none'; base-uri 'none'` gehärtet (beide Manifeste, `manifest_policy.py`). | Build/Validate + beide Browserflows; `data:` bleibt für PNG-Dekodierung erlaubt und ist dokumentiert. |

## Niedrige Befunde

| ID | Korrektur | Nachweis |
| --- | --- | --- |
| L1 | Canvas wird in Zielhöhe alloziert und nur bei Wachstum (bis 125 %) vergrößert; Speicherprüfung rechnet gegen die aktuelle Höhe. | Stitcher-Unit-Tests + Pixelstreifen über alle Abschnitte. |
| L2 | Retry-Knöpfe übergeben das Ziel explizit an `runCapture`; Auswahl und gespeicherte Einstellung bleiben unverändert. | Usability-Regression prüft `captureTarget`-Wert und `chrome.storage.local`. |
| L3 | Protokollvalidierung bleibt doppelt (Content-Skript muss dependency-frei injizierbar sein); Test prüft beide Kopien gegen denselben Vertrag. | Neuer Unit-Test vergleicht `protocol.js`-Prüfung mit den Bedingungen in `capture-page.js`. |
| L4 | Capture-Styles laufen über `document.adoptedStyleSheets`, Fallback `<style>`; Restore entfernt das Sheet zuverlässig. | Browserflow (Chrome/Firefox) + neuer CSP-Fixture (`style-src 'self'`). |
| L5 | Controller führt `coveredBottom` und wählt die nächste Position aus dem bereits Erfassten; Wachstum nimmt nur neue Abschnitte auf. | Browser-Regression mit nachgeladenem Inhalt (Zähler der Aufnahmen). |
| L6 | Der DOM-Scan läuft nur bei `internal` oder wenn das Dokument nicht scrollt; Body ist Kandidat. | Code + `internalCandidate`/`mixedScroll` grün. |
| L7 | `pruneExpiredCaptures()` läuft in eigenem try/catch; Editor öffnet trotz Fehler. | Code; kein eigener Test (der Helfer ist im Modul gebunden, ein Fehler wäre nur über ein manipuliertes IndexedDB-Objekt injizierbar). |
| L8 | `resultVisible`-Zustand: Start- und Ergebnisaktionen nie gleichzeitig sichtbar. | Workflow-Regression prüft Sichtbarkeit nach „Capture again“. |
| L9 | Escape wirkt nicht mehr in fremden Eingabefeldern (nur Leinwand/Textdialog). | Neuer Test: Escape im Dateinamenfeld lässt Crop-Auswahl stehen. |
| L10 | Tooltip-Listener gibt Escape nicht mehr weiter-fressend weiter (`preventDefault`/`stopPropagation` entfernt). | Usability-/Editor-Tests + neuer Test: ein Escape schließt den Textdialog. |
| L11 | `reducePoints` liefert bei Mehrpunkt-Eingaben immer ≥2 Punkte; `pointerMove` prüft die Länge zusätzlich. | Unit-Test mit kollabierender Geste. |
| L12 | Metadaten nutzen `normalizeCropToImage` (exportiert aus `editor-export.js`). | Unit-Test mit fraktionalem Crop. |
| L13 | Overlay deckt nur das skalierte Bild (`layoutOverlay`), Sichtbarkeitsgrenzen aus Bild∩Bühne. | Browser-Regressions: Scrollleisten bedienbar, Klick neben Bild erzeugt keine Annotation. |
| L14 | `pointerDown` ignoriert weitere Zeiger während einer laufenden Geste und `isPrimary === false`; `setPointerCapture`/`releasePointerCapture` werfen nicht mehr in synthetischen/beendeten Zeigern. | Browser-Regression mit zweitem Pointer (Strich beginnt am ersten Punkt). |
| L15 | `validate.py` lehnt DOM-Sinks, Inline-Handler und `javascript:`-URLs ab. | Negativtests in `tests/archive_validation_test.py`. |
| L16 | Pflichtdateilisten in `validate.py` und `build.py` enthalten alle Laufzeitmodule und HTML-Routen. | Negativtest: gelöschtes Modul bricht `npm run validate`. |
| L17 | `addons-linter` 10.18.0 liegt in `tools/amo-linter` mit eigenem Lockfile (+Integrität) und wird von `verify.mjs` per `npm ci --prefix` genutzt. **Abweichung:** nicht als Root-`devDependency`, weil seine transitive Dev-Kette `npm audit` im Root-Gate rot macht; die Version ist exakt gepinnt. | `npm test` (Audit grün, AMO-Linter läuft). |
| L18 | Release-Job nutzt Node 22 wie CI/Browserjobs. | Workflow-Diff. |
| L19 | Python in CI und Release auf `3.13` gepinnt. | Workflow-Diff. |
| L20 | CodeQL analysiert `javascript-typescript, python`. | Workflow-Diff; Check-Name `analyze` unverändert. |
| L21 | `history.js`/`resize.js` nutzen `t()`; neuer Katalogschlüssel `ui_invalid_annotation_resize`; i18n-Test verbietet künftig englische Literale in Fehlermeldungen. | Unit-Tests. |
| L22 | `accessibility.test.js`: Kontraste aller Textfarben auf allen Flächen (beide Themes), Namen aller Controls, genau ein `h1`, keine Heading-Sprünge, Live-Regionen. Editor-`--accent` leicht abgedunkelt (4,43 → >4,5 auf `--surface-muted`). | `npm run test:unit`. |
| L23 | Zentraler Legal-Link extern verifiziert (HTTP 200, 2026-12-28) und in `LANDING_DEPLOYMENT.md` begründet; Deployment-Probe prüft weiter den Link. | `scripts/verify-deployment.mjs`. |

## Weitere Aufräumarbeiten

- Tote Zweige `sticky-top`/`sticky-bottom` in `applySectionVisibility` entfernt.
- `docs/ARCHITECTURE.md` (auch `visible` wird gespeichert) und `docs/CAPTURE_ENGINE.md`
  (neue Erreichbarkeits-/Speicherlogik, effektive Pixelgrenze) aktualisiert.
- Editor: sichtbare `h1` („KoalaShot Editor“) ergänzt, Message-Cards auf `h2` umgestellt.

## Prüfungen

- `npm run test:unit` — 60 Tests grün.
- `npm run lint` — sauber.
- `npm run build` / `validate` / `test:archives` — grün.
- `npm run test:usability`, `npm run test:regressions`, `npm run test:browser:chrome`,
  `npm run test:browser:firefox` — grün (Chromium/Firefox lokal).
- `npm test` (verify) — inkl. `npm audit`, AMO-Linter und Release-Asset-Prüfung grün.
