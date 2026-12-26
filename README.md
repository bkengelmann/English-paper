# Whipstitch

An English paper piecing planner for the phone. Lay out hexagons, diamonds, triangles, half hexagons and jewels, paint them with your own fabrics, and print full-size paper templates, fabric cutting templates and the yardage.

Open it in Safari, tap Share, then **Add to Home Screen**. It works offline after the first visit and saves everything on the phone.

## What it does

- **Layouts:** hexagons, 60° diamonds (tumbling blocks), triangles, half hexagons, hexagons with triangles (six-point stars), hexagons with diamonds (diamond stars), and jewels (long hexagons).
- **Starters:** Grandmother’s Flower Garden, Tumbling blocks, Diamond stars, Star lace, Pinwheel hexagons, Zigzag ribbons, Jewel rows, or a blank sheet of papers.
- **Design:** Paint (tap or drag), Ring (paints the pieces around the one you tap, for rosettes), Fill, Pick, Erase and Move. Pinch to zoom, undo and redo, Value view in gray, scrappy scatter.
- **Size:** finished edge length from ½″ to 6″, bed-size presets or any width and height, and edges kept as whole shapes or trimmed straight.
- **Fabrics:** solid colors or a photo of the fabric, cropped and scaled to the inches it covers so prints show at true size. Note how much you have and the app tells you if you’re short.
- **Cut:** pieces by fabric and shape, sheets of papers to print, and yardage with strips across the width of fabric (pieces nest point up, point down where that saves fabric) plus fat quarters. Seam allowance (⅜″ by default), usable width and extra are settings.
- **Templates:** a pattern page with the quilt and fabric list, paper templates laid edge to edge at finished size, and fabric cutting templates with the allowance, each with a 1″ check square. If the square prints a little off, enter what it measured and the templates are corrected.
- **Quilts:** keep several, copy one, and save or load a backup file.

## Files

`index.html`, `style.css`, `model.js` (all the geometry and math), `app.js` (screens and touch), `sw.js` (offline), `manifest.webmanifest`, `icons/`.

## Tests

```
node tests/model_test.js
JSDOM=/path/to/node_modules/jsdom node tests/ui_test.js
```
