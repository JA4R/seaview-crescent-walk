# seaview-crescent-walk

A first-person walk around Seaview Crescent, built from code.

![The palm avenue in late afternoon](renders/avenue_afternoon.jpg)

A walkable Three.js scene of Seaview Crescent (海堤灣畔), Tung Chung, Hong Kong. There are no model files and no image textures. The inputs were one OpenStreetMap extract and six reference photos, and everything you see is computed when the page loads.

## Run it

```sh
python3 -m http.server 8080      # any static server works
# open http://localhost:8080
```

Opening `index.html` directly from disk will not work, because browsers block ES modules on `file://`. There is no build step, so GitHub Pages can serve the repository root as it is. Three.js 0.187.0 loads from jsDelivr through the import map in `index.html`, so you need a connection the first time.

| Key | Action |
|---|---|
| W A S D, mouse | Walk and look (drag to look if the pointer is not captured) |
| Shift | Run |
| F, then E / Q | Fly, up / down |
| 1 to 7 | Jump to a viewpoint |
| T | Late afternoon, morning, dusk, evening |
| M | Final image, clay, ambient occlusion, depth, wireframe |
| Esc | Bring the panel back |

On a touch screen, an on-screen W A S D pad appears once you start walking. Press a corner of the pad to go diagonally, drag anywhere else to look, and tap **Run** to switch running on or off. **Up** and **Down** appear in fly mode.

**Start with M.** Clay shows what is geometry and what is only texture. Wireframe shows where the triangles go. The occlusion view shows a pass you would otherwise only notice if it were missing.

## The workflow

1. **Inspect the data before designing anything.** The OSM extract turned out to hold detailed footprints (about 70 points per tower), levels, roads, paths, woods and even the elevated walkways, but no heights and no individual trees. That decided what could be measured and what had to be judged.
2. **Orient the photos on the map.** Photo 1 looks west-south-west along the palm avenue, past the clubhouse corner. Photos 2 and 6 look up the driveway from the gate on Wai Tung Road. Once each camera is placed, a photo becomes a source of heights and proportions instead of just a mood.
3. **Convert the map to metres.** `tools/osm_to_layout.py` projects latitude and longitude to a flat plan and writes `src/layout.js`. Every later file works in metres east and north.
4. **Build big to small.** Towers, podium, roads, then planting, then street furniture. All of it goes through one geometry builder (`Batch` in `src/util.js`).
5. **Add materials, then light.** Lighting did more for the image than any single model.
6. **Render from the photo positions, compare, fix, repeat.** `tools/shoot.mjs` takes headless stills. This took four main rounds, and "What went wrong" below lists what they caught.
7. **Test the walking separately from the looks.** A script drove the player around at random and checked it never ended up inside a solid.

## What is real and what is not

| Element | Source | Confidence |
|---|---|---|
| Tower, podium, pool and tennis positions | OSM | Good, limited by the mapping |
| Roads, footpaths, elevated walkways, woods | OSM | Good for position; widths are estimates |
| Tower floor counts (53 and 54) | OSM levels | As mapped |
| Tower height, about 151 to 154 m to the roof | **Estimated**: 14 m base + (levels − 3) × 2.75 m | Plausible; not surveyed |
| Podium heights, roof shape, columns, gate, walls | Read off the photos by eye | Approximate |
| Bay windows, open refuge floor, roof canopies | Photos, repeated on every tower | Right character, not the exact unit layout |
| Palm rows and other trees | Photos for style and rows; exact positions generated | Invented positions |
| Seafront line, covered walk, seafront road | Judged from photos 3 and 4; outside the OSM extract | Rough |
| Other towers, airport, hills | Judged from photos 3 to 5 | Backdrop only |
| Shop names and shop interiors | **Invented** | Deliberately not the real tenants |
| Sun direction | Calculated for mid-June at 22.3° N | Real bearings for the first two times; dusk is approximate. The evening moon is placed for composition |

In late afternoon the facades facing the gate really are in shade: they face north-east. Use **Morning** at the gate to see them lit.

## The files

| File | What to learn from it |
|---|---|
| `src/util.js` | Seeded randomness, polygon insetting, polyline offsetting, and `Batch`, which merges thousands of boxes into one draw call |
| `src/textures.js` | PBR textures from noise: colour, height and roughness together, with the normal map derived from height |
| `src/sky.js` | One analytic sky function shared by the dome, sea, haze and environment light; also the sea shader and the four light presets |
| `src/materials.js` | Patching `MeshStandardMaterial` with `onBeforeCompile` for grime, per-window variation, wind and leaf translucency |
| `src/towers.js` | Footprint to facade: classify each wall, model one storey, instance it up the building |
| `src/podium.js` | Clubhouse, folded roof, shop fronts, brick lattice, pool deck |
| `src/ground.js` | Roads, paving, kerbs, gate, signs, lamps, walkways, waterfront |
| `src/vegetation.js` | Palms with real leaflets, trees from leaf cards, hedges, grass |
| `src/evening.js` | Night lighting: every lamp and shop front baked into one light map, sharing five real lights, airport lights |
| `src/backdrop.js` | Sea plane, neighbouring estates, airport, hills |
| `src/pipeline.js` | Post-processing written by hand: occlusion, bloom, haze, tone mapping |
| `src/player.js` | Pointer lock, touch pad, movement, spatial grid, collision |
| `src/main.js` | Load order, cascaded shadows, viewpoints, quality settings, frame loop |
| `tools/osm_to_layout.py` | Map to metres |
| `tools/shoot.mjs` | Headless screenshots for checking |
| `data/map.osm` | The OpenStreetMap extract, with mapper usernames removed |
| `data/adjustments.json` | Shapes redrawn by hand over the map, kept apart from the code for licensing |
| `renders/` | Stills from the finished scene, including clay, occlusion and wireframe |

## Techniques worth stealing

**Model one storey, repeat it.** `storey()` walks the footprint edge by edge. For each wall it casts a ray outwards. If the ray hits the same tower, the wall is in a light well and gets small windows, pipes and air-conditioners. If not, it gets a projecting bay window. That single storey becomes an `InstancedMesh` with one matrix per floor.

**Give every pane its own identity.** Each pane stores three random numbers in its vertex colour. The shader hashes them with the floor number to choose tint, curtain, lit or unlit, and a tiny tilt. The tilt breaks up the reflection, which is what stops a glass tower looking like one sheet of plastic.

**Cast shadows from stand-ins.** The detailed facades cast no shadow. A plain extrusion of the footprint, shrunk slightly, does it for them. It is far cheaper and avoids the facade shadowing itself with noise.

**Use one sky for everything.** Reflections, haze, ambient light and the visible sky all call the same GLSL. They cannot disagree, and disagreement is a common reason scenes look composited.

**Fake volume in trees with normals.** Leaf cards are flat, but their normals point away from the centre of the crown, so the crown shades like a rounded mass. Cards near the middle are darkened to suggest depth.

**Let light through leaves.** The foliage material adds a term for sun arriving from behind. It uses the already-shadowed light colour, so leaves in shade do not glow.

**Hide repetition with large-scale noise.** Paving tiles repeat every 1.6 m. A slow world-space noise over the top breaks the grid at a distance.

**Bake the lamps you cannot afford.** Only five lamps can be real lights. In the evening every lamp is also drawn into a small map of the ground, using the same falloff, and the shader subtracts whatever the real five already add. All the pools stay lit, and none of them pops as you walk.

**Work in HDR, tone map last.** The scene renders to a half-float target. Occlusion, bloom and distance haze are applied in linear light, and the ACES curve comes at the very end.

## What went wrong, and the fix

| Symptom | Cause | Fix |
|---|---|---|
| Distant trees went bald | Averaging alpha in mip levels drops leaves below the cut-off | Boost alpha by the mip level in use |
| Hills 9 km away were vivid green | The "is this sky?" depth test was too loose, so haze skipped them | Tighten the threshold |
| Window panes had speckled noise | Interpolated vertex colours varied slightly before hashing | Quantise before hashing |
| The gate nameplate had a mesh pattern | Two surfaces at the same depth | Move the plate 2 cm forward |
| Traffic signs had the pole in front | Sign offset had the wrong sign | Flip it |
| Palms looked frosted | Specular sheen on thin leaflets against the sun | Raise roughness, lower reflections, darken the tint |
| Soffits looked nearly black | The environment had a very dark ground, so nothing bounced up | Brighten the ground half of the environment |
| Clubhouse looked too large against photo 1 | The camera was too close | Recalculate the camera distance from the photo |
| The view suddenly swung round while moving the mouse slowly | Browsers can report one huge false movement while the pointer is locked | Ask for raw mouse input, and drop single jumps far beyond the recent pace |
| Very slow machines kept full quality | The frame timer ignored frames over 500 ms | Cap the value instead of ignoring it |

## Performance

About 6 million triangles and 280 draw calls per frame at the palm avenue on High, counting all three shadow passes.

**Frame rate on a real GPU has not been measured.** The scene was built and checked on a machine with no GPU. If the frame rate drops, the page first lowers its internal resolution, then steps down the quality setting. The current rate shows at the bottom of the panel.

If you need more speed, try these in order:

1. Set `castShadow` to false for the woods in `vegetation.js`.
2. Lower the leaf-card counts in the `tree(...)` calls.
3. Lower the leaflet count `M` in `palm()`.
4. Use two shadow cascades instead of three in `main.js`.

## Known limits

- It reads as a good architectural visualisation, not a photograph. Foliage and ground clutter up close are the weakest parts.
- The ground is flat. You cannot climb to the podium deck or the elevated walkways, except by flying.
- There are no people, vehicles or sound.
- The sea reflects the sky but not the buildings.

## Change it

- **New viewpoint:** add a line to `VIEWS` in `main.js`: English label, Cantonese label (`zh`), then east, north, height, compass bearing, pitch.
- **New light:** add an entry to `TIMES` in `sky.js`, with `label` and `zh` for the two menu languages. `az` is the compass bearing and `el` the height of the sun in degrees. `lamp: 1` turns the lamps on; `night: 1` makes the light a moon and adds stars, light pools and lit shops.
- **Another place:** export a new `.osm` file, change `LAT0`, `LON0` and the way IDs in `osm_to_layout.py`, redraw `data/adjustments.json`, run `npm run layout`, then rewrite `podium.js` and `ground.js`. Sky, materials, textures, planting, pipeline and player carry over unchanged.
- **Closest route to real photorealism:** replace the generated textures with scanned ones, the leaf cards with scanned plants, and the analytic sky with an HDRI. The code structure stays the same.

## Taking test stills

```sh
npm install && npx playwright install chromium
node tools/shoot.mjs renders avenue:afternoon gate:morning avenue:afternoon:1
node tools/shoot.mjs renders "@4,86,1.7,268,6,60:dusk"      # east, north, height, bearing, pitch, fov
```

The third part of a shot name is the render view: 0 final, 1 clay, 2 occlusion, 3 depth, 4 wireframe.

## Licence

This repository uses two licences.

| Files | Licence |
|---|---|
| Everything not listed below | [MIT](LICENSE) |
| `data/map.osm`, `data/adjustments.json`, `src/layout.js` | [ODbL 1.0](data/LICENSE.md), © OpenStreetMap contributors |

- The images in `renders/` are MIT too, but they are made from OpenStreetMap data, so keep the credit "© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)" wherever you show them. The page itself shows it in the side panel.
- Three.js notices, including the source of the tone-mapping curve, are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- The reference photos belong to the property agencies that watermarked them. They were used only for reference and are not in this repository. Please do not add them.
- This is an unofficial project, not connected with the estate, its owners or its managers. The licences give no rights in their names or signs.
- The code was largely written with Claude, an AI model.
