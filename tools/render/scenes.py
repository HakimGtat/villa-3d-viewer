"""The surroundings and the light of a house's pictures, so that no two houses look alike.

A plan names its scene (`scene`, "rain" without one). Give each new house one that the houses
already shown do not use: tools/house/build.mjs says when it is taken. A time of day is:
  sky      colours from the horizon up
  light    strength of the sky           cloud, heaps   thin streaks, or white heaps, 0 to 1
  sun      strength of the sun, with sun_color and `low` (its height in degrees, over the camera's own)
  glow     color of the sky round the sun    stars       0 or 1
  mist     how thick the morning mist is
  lamps    wall lamps and lines of light     rooms       ceiling lights behind the curtains
`indoors` changes those for the rooms; `bright` is how light a room picture is on
average, `windows` the daylight from the windows, `reading` the table and floor lamps.
`style` is what furnish.py hangs and lays in the rooms."""

RAIN = {
    "road": "street",
    "times": {
        "day": {"sky": ["#eef4fa", "#b4d2f2", "#5f97dc"], "light": 1.15, "cloud": 0.3, "sun": 4.2, "lamps": 0, "rooms": 0.15, "exposure": 0.1},
        "sunset": {"sky": ["#ccc8cc", "#93aac2", "#587ba3"], "light": 0.95, "cloud": 0.4, "sun": 0, "lamps": 1.15, "rooms": 1.1, "exposure": 0.55},
        "night": {"sky": ["#5b6d90", "#33466f", "#16223f"], "light": 0.36, "cloud": 0.4, "sun": 0, "lamps": 0.7, "rooms": 0.75, "exposure": 0.95},
    },
    # Indoors the camera opens up, and by day a little white light stands in for what a photographer brings.
    "indoors": {"day": {"rooms": 0.03, "exposure": 0.45, "light": 2.2}, "sunset": {"exposure": 0.6, "rooms": 0.3}, "night": {"exposure": 0.7, "rooms": 0.28}},
    "style": {"art": ("stroke", "arc", "ink"), "sofa": "#CFC7B8", "rug": "grid", "line": "#3a3733"},
}

# A dry gravel lane, a white fence and a meadow, each picture in a light of its own.
COUNTRY = {
    "road": "lane",
    "times": {
        "morning": {"sky": ["#ffe3bd", "#e6e0e0", "#6aa0e2"], "light": 1.15, "cloud": 0.15, "sun": 10, "sun_color": (1.0, 0.74, 0.46), "low": 16, "glow": "#ffcf8a", "mist": 0.0035, "lamps": 0, "rooms": 0.25, "exposure": 0.0},
        "day": {"sky": ["#dcebf7", "#7fb2e6", "#2f6fc0"], "light": 1.0, "cloud": 0, "heaps": 1.0, "sun": 5.0, "lamps": 0, "rooms": 0.1, "exposure": -0.05},
        "sunset": {"sky": ["#ffb870", "#dba9a8", "#4477c4"], "light": 0.85, "cloud": 0.35, "sun": 4.6, "sun_color": (1.0, 0.56, 0.26), "low": 11, "glow": "#ff9a4a", "lamps": 0.35, "rooms": 1.0, "exposure": 0.25},
        "night": {"sky": ["#3c5484", "#1d3157", "#0b1428"], "light": 0.5, "cloud": 0, "sun": 0, "stars": 1, "lamps": 0.8, "rooms": 0.7, "exposure": 1.0},
    },
    "indoors": {
        "day": {"rooms": 0.03, "exposure": 0.45, "light": 2.2},
        "morning": {"rooms": 0.03, "exposure": 0.45, "light": 1.8, "mist": 0},
        "sunset": {"rooms": 0.02, "exposure": 0.6, "light": 1.1, "bright": 0.47, "lamps": 0, "windows": 0.4, "balance": (1.07, 1.0, 0.9)},
        "night": {"rooms": 0.02, "exposure": 0.9, "light": 1.6, "bright": 0.36, "reading": 0.5, "balance": (0.98, 1.0, 1.05)},
    },
    "style": {"art": ("hills", "sprig", "fern", "field"), "sofa": "#7E5645", "rug": "bands", "line": "#7E94A3"},
}

SCENES = {"rain": RAIN, "country": COUNTRY}
