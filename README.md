# MCT-Lernpfad Viewer

Der native Linux-Viewer verwendet GTK4 und WebKitGTK. Seine Software liegt
unter `app/`: `main.c` stellt den nativen Host bereit; `index.html`,
`viewer.js` und `viewer.css` bilden die Viewer-Shell.
Das Markdown-Parsing übernimmt das lokal vendorte `markdown-it`.
Viewer-spezifische Nachbearbeitung wie `IMPORTANT` und `MERKSATZ` sowie
Syntax-Highlighting für C++-/Arduino-Codeblöcke liegen in `app/viewer.js`.

Die Lerninhalte (`mct-lernpfad.md`, `diagrams/`, `fonts/`) bleiben im
Repository-Root. Der Viewer lädt sie zur Laufzeit. Nix verwendet nur `app/`
als Viewer-Quellbaum, sodass reine Inhaltsänderungen bei unveränderten
Build-Inputs keinen neuen Viewer-Build auslösen.

## Viewer-Abhängigkeiten aktualisieren

`markdown-it` wird nicht über npm installiert und nicht von einem CDN geladen.
Die gepinnte JavaScript-Datei wird reproduzierbar über Nix nach `app/vendor/` kopiert:

```bash
nix run .#update-viewer-deps
```

Danach die erzeugten Dateien direkt zu Git hinzufügen und mit committen:

```bash
git add app/vendor/markdown-it.min.js app/vendor/LICENSE.markdown-it
```

Das `git add` ist auch vor einem Test mit `nix build` oder `nix run` nötig, weil
Git-basierte Flakes ungetrackte Dateien nicht in den Quellbaum aufnehmen.

## Linux-Viewer

Die Flake unterstützt `x86_64-linux` und `aarch64-linux`.

Entwicklungsumgebung:

```bash
nix develop
```

Bauen:

```bash
nix build
```

Den Lernpfad aus dem Repo-Root anzeigen:

```bash
nix run
```

Oder eine andere Markdown-Datei öffnen:

```bash
nix run . -- path/to/datei.md
```

Der Linux-Viewer besteht nur aus einer kleinen GTK4/WebKitGTK-Hülle. Die
Viewer-Shell wird aus dem Nix-Paket geladen; Markdown und relative Ressourcen
wie `diagrams/*.svg` werden dagegen aus dem Verzeichnis der geöffneten
Markdown-Datei gelesen.

Beim lokalen Kompilieren innerhalb von `nix develop` wird die Shell aus
`app/` geladen. Die folgenden Befehle werden im Repo-Root ausgeführt:

```bash
meson setup build app
meson compile -C build
./build/mct-viewer
```

## Smoke-Test

Aus dem Repo-Root im normalen grafischen Desktop:

```bash
nix run --no-update-lock-file .#smoke-test
```

Dieser Aufruf startet zuerst die normale DevShell und prüft Meson. Danach
startet er den regulären Viewer mit `--smoke-test` und dem tatsächlichen
Lernpfad. GTK4, WebKitGTK und der Markdown-Renderer werden wie beim normalen
`nix run` verwendet. Bei bestätigtem Rendering beendet sich der Viewer
automatisch; fehlt die Bestätigung, schlägt der Test nach 30 Sekunden fehl.
Der Test benötigt eine laufende grafische Sitzung und verändert keine
Lerninhalte oder vendorten Abhängigkeiten.

## Aktuelle UE nach VS Code exportieren

Mit **Export ZIP** in der Toolbar wird die *ausgewählte* Unterrichtseinheit
(`Basis`, `UE 1` usw.) exportiert – nicht nur der sichtbare Scroll-Ausschnitt.
Das Archiv enthält eine Markdown-Datei und die dazugehörigen lokalen Bilder.
Nach dem Entpacken kann die `.md`-Datei direkt in der normalen Markdown-Vorschau
von VS Code angezeigt werden (keine Viewer-Erweiterung nötig).

- Add-/Replace-UE-Tags werden entsprechend der Auswahl aufgelöst und entfernt.
- `<object data="...svg">` wird in gewöhnliche Markdown-Bilder umgewandelt.
- SVG-Stylesheets (`@import url("diagram-theme.css")`) werden eingebettet;
  externe Fonts werden nicht mitkopiert, stattdessen werden Schrift-Fallbacks
  verwendet. SVGs bleiben skalierbar und transparent. Ihre eingebettete
  Farbpalette passt sich an das von der Bild-Einbettung angebotene helle oder
  dunkle Farbschema an. Beliebige eigene VS-Code-Hintergrundfarben sind beim
  externen SVG-Bild nicht auslesbar; ein dunkelblaues Theme profitiert von
  kontrastreichen Farben und halbtransparenten Diagrammflächen.
- Bei interaktiven SVGs wird der **momentan angezeigte Zustand** als statisches
  SVG gespeichert. Skripte werden entfernt. Kann der Host nicht auf das
  tatsächlich dargestellte SVG zugreifen, schlägt der Export mit einer
  Meldung fehl, statt einen falschen Snapshot zu exportieren.
- Markdown-Bilder (`![...](...)`) werden mit ihren lokalen Dateien verpackt.
  Entfernte Web-Bilder bleiben externe Referenzen. Komplexes HTML, SVGs mit
  weiteren externen Ressourcen sowie Dateien außerhalb des Dokumentordners
  sind nicht allgemein exportierbar und führen zu einer Fehlermeldung.

Unter GTK/WebKitGTK öffnet sich ein nativer Speicherdialog.
Die UE-Exportlogik liegt in `app/viewer-export.js`.
Für ZIP wird kein zusätzliches JavaScript-Paket benötigt; die Dateien werden
unkomprimiert in einem standardkonformen ZIP-Archiv (STORE) gespeichert.

Der vom UE-Export unabhängige **Batch-Export aller statischen SVG-Diagramme**
sowie deren Verteilung in die Kurs-Repositories liegt unter `export/`.
Aufruf, Zuordnungstabelle, `--check` und das interaktive `--fix` sind in
[`export/README.md`](export/README.md) beschrieben. Interaktive SVGs werden
beim Batch-Export bewusst ausgelassen.

## SVG-Diagramme einbetten

Die Diagramme werden grundsätzlich als `<object>` eingebettet:

```html
<object
  data="diagrams/setup-loop.svg"
  type="image/svg+xml"
  width="100%"
  height="390">
  Ablauf von setup() und loop()
</object>
```

Der Viewer löst relative Bild-, Object- und Iframe-URLs gegen das Verzeichnis
der geöffneten Markdown-Datei auf. Dadurch können Dokumente mit ihren lokalen Ressourcen unabhängig vom
Installationsort des nativen Viewers geöffnet werden.

## Farben und transparente SVGs

`viewer.css` bleibt für die Markdown-Anwendung zuständig,
`diagrams/diagram-theme.css` definiert die Farbrollen der selbstständigen SVGs.
Eine Zusammenfassung würde die SVGs unnötig an den Viewer koppeln.

- **Im Viewer** liest `viewer-theme.js` die tatsächlich berechnete `body`-
  Hintergrundfarbe und erzeugt kontrastreiche Farben, auch bei einem frei
  konfigurierten blauen Hintergrund. Die Variablen werden nur temporär in die
  per `<object>` geladenen SVGs eingefügt. Der UE-Exporter entfernt diese
  Viewer-spezifischen Regeln aus dem Snapshot.
- **Als normales Markdown-Bild** erhält ein SVG keine CSS-Variablen seines
  umgebenden Editors. Seine eingebettete Stylesheet-Palette reagiert daher
  auf das vom Host übergebene helle/dunkle `color-scheme` und verwendet
  transparente Flächen. Eine pixelgenaue Anpassung an beliebige Editor-Farben
  wäre bei externen Bildern ohne Zusammenarbeit mit dem Host nicht möglich.
- **Batch-Export** und **UE-Export** betten die CSS-Definitionen ein, ohne
  weiße Hintergrundflächen zu ergänzen. Die Grafikfarben bleiben unabhängig
  davon, mit welchem Theme der Export ausgelöst wurde.

Für den visuellen Abnahmetest sind mindestens ein heller, ein dunkler und ein
blauer Hintergrund relevant (WebKitGTK und VS-Code-Preview).

## Diagramm-Fonts

Einmalig aus dem Repo-Root:

```bash
./scripts/fetch-diagram-fonts.sh
```

Das Skript legt Inter 4.1 und JetBrains Mono 2.304 samt Lizenzdateien unter
`fonts/` ab. Die SVGs verwenden diese lokalen Dateien und fallen nur dann auf
Systemfonts zurück, wenn die Dateien fehlen.

## Absichtliche Einschränkung

Das Markdown wird mit dem lokal vendorten `markdown-it` gerendert. Raw HTML bleibt
absichtlich aktiviert, damit `<object>` und die interaktiven SVG-Diagramme
funktionieren. Deshalb nur vertrauenswürdige Markdown-Dateien damit öffnen.

## Unterrichtseinheiten

Der Viewer kann den Lernpfad als zeitliche Folge von Unterrichtseinheiten
anzeigen. Die Basisansicht enthält nur ungetaggten Inhalt; mit `‹` und `›` oder
den Pfeiltasten wird durch `Basis`, `UE 1`, `UE 2`, ... geblättert. Die aktuelle
Ansicht steht zusätzlich als `?ue=n` in der URL.

Neue Inhalte werden mit einem schmalen grünen Gutter markiert. In Codeblöcken
wird der Gutter zeilenweise gesetzt, so dass auch einzelne neu hinzugekommene
Codezeilen in einem bereits bestehenden Beispiel sichtbar werden.

Add-Blöcke können in beiden unterstützten Schreibweisen notiert werden:

```text
<!-- begin UE:3 add -->
neuer Inhalt
<!-- end -->
```

oder:

```text
<!--@UE:3 begin add-->
neuer Inhalt
<!--end-->
```

Ersetzungen verwenden einen alten und einen neuen Zweig:

```text
<!--@UE:7 begin del-->
alter Inhalt
<!--add-->
neuer Inhalt
<!--end-->
```

UE-Blöcke dürfen verschachtelt werden. Eine innere Änderung muss zeitlich in
dem Bereich liegen, in dem ihr umgebender Inhalt existiert. Ein Inhalt, der erst
in UE 5 entsteht, kann also nicht bereits in UE 3 verändert werden. Ebenso kann
Inhalt im `del`-Zweig einer Ersetzung nicht erst nach der Ersetzung verändert
werden.

Die Steuertags stehen jeweils allein in einer Zeile. Sie funktionieren auch in
Fenced-Codeblöcken, Tabellen, Listen und Blockquotes. Fehler wie fehlende
`<!--end-->`-Tags, ein fehlendes `<!--add-->` in einem Replace-Block oder
zeitlich unmögliche Verschachtelungen werden im Viewer mit Zeilennummer und
Kontext angezeigt.

## Zoom für die Tafel

Der Viewer vergrößert und verkleinert den **gesamten Dokumentinhalt**
(Markdown, Code, Tabellen und eingebettete SVG-Diagramme). Die Toolbar
bleibt gleich groß. Die Zoomstufen reichen von 75 % bis 300 %.

- `Strg++` (bzw. `Strg+=`): vergrößern; `Strg+-`: verkleinern
- `Strg+0`: auf 100 % zurücksetzen
- Alternativ die Schaltflächen `−`, `100 %`, `+` in der Toolbar verwenden.

Der Zoom bleibt beim Wechsel zwischen Unterrichtseinheiten erhalten.
Er betrifft nur die Anzeige, nicht die Markdown- oder SVG-Dateien.

## Anderes Theme für Viewer testen

```bash
GTK_THEME=Adwaita:dark nix run
GTK_THEME=Adwaita nix run
```

## Benannte Unterrichtseinheiten

Optionale Metadaten am Anfang der Markdown-Datei, z. B.
`<!-- lesson 6: 05 – Registerzugriff -->`, ändern nur die Anzeige im Viewer.
Die numerischen UE-Tags und `?ue=6` bleiben unverändert. Ohne Namen wird wie
bisher `UE 6` angezeigt. Die Metadaten erscheinen nicht im UE-Export.

## Interaktive Debugger

Die drei SVGs unter `diagrams/debugger-*.svg` verwenden gemeinsam
`debugger.js` und `diagram-theme.css`. Sie simulieren definierte C++-Ausschnitte
und keinen allgemeinen C++-Interpreter. Reset stellt den Anfangszustand wieder
her, Step zurück setzt auch manuelle Speicheränderungen zurück. Im Switch
lassen sich einzelne Zeilen aus- und einkommentieren; Codeänderungen starten
die Ausführung neu. Der ZIP-Export enthält statische Momentaufnahmen.

Die reinen Zustandsübergänge lassen sich mit `node --test tests/debugger.test.cjs`
prüfen (keine zusätzlichen Pakete).
