# Flyrute (working name)

Offline animated flight map with satellite imagery on 3D terrain. Oslo - Athens, both directions.

Drag to look around and tilt, pinch to zoom. The **3D** button switches to a flat map.

## Run on GitHub Pages
1. Put all files in the root of a public repository.
2. Settings > Pages > Branch `main`, folder `/ (root)`, Save.
3. Open the Pages link on your phone, press **Download map** on wifi, then add it to the home screen.
4. Test in flight mode before a real flight.

## Limits
- Route is a great circle, not the real flight plan.
- Position comes from departure time and duration; GPS can correct it.
- No weather yet.
- Mountains and flight height are stretched so they show when zoomed out. The climb and descent are illustrative.

## Credits
Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0.
Heights: Terrain Tiles (Mapzen, hosted on AWS), sources: https://github.com/tilezen/joerd/blob/master/docs/attribution.md

3D map: MapLibre GL JS 5.24.2 (BSD-3-Clause, see maplibre-LICENSE.txt).

The MIT license covers the code, not the imagery, heights or MapLibre.
