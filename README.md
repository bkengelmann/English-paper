# Whipstitch

An English paper piecing planner for the phone. Lay out hexagons, diamonds, triangles, half hexagons and jewels, paint them with your own fabrics, and print full-size paper templates, fabric cutting templates and the yardage.

Open it in Safari, tap Share, then **Add to Home Screen**. It works offline after the first visit and saves everything on the phone.

## What it does

- **Layouts (14):** hexagons, tumbling 60° diamonds, triangles, half hexagons, hexagons with triangles, hexagons with diamonds, jewels, squares, octagons with squares, eight-point stars (45° diamonds, squares and octagons), diamond rows, kites, clamshells and apple cores.
- **Adjustable shapes:** jewels from 1½× to 4× long, and diamond rows with 30°, 36°, 45°, 60° or 72° points. Papers, templates and yardage follow.
- **Starters (14):** Grandmother’s Flower Garden, Tumbling blocks, Diamond stars, Star lace, Pinwheel hexagons, Zigzag ribbons, Jewel rows, Octagon tiles, Eight-point stars, Kite flowers, Clamshell ombré, Apple core charm, Diamond ribbons, Postage stamps, a blank sheet, and any design you save as your own starter.
- **Design:** Paint (tap or drag), Ring (the pieces around the one you tap, for rosettes), Row, Column, Fill, Pick, Erase and Move. Mirror painting left to right, top to bottom, four ways, or turned six ways on hexagon layouts. Pinch to zoom, undo and redo, Value view in gray, scrappy scatter.
- **Size:** finished edge length from ½″ to 6″, bed-size presets or any width and height, and edges kept as whole shapes or trimmed straight.
- **Fabrics:** a color picker or a typed hex code, or a photo of the fabric, cropped and scaled to the inches it covers so prints show at true size, and turned 45°, 90° or 135° for bias stripes. Save fabrics to a library shared by every quilt. Note how much you have and the app tells you if you’re short.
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
