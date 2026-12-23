# The world.json guide

Each scenario can have a `world.json` file next to its `README.md`. It adds these tabs to the scenario page:

| Tab | Comes from | What it shows |
| --- | --- | --- |
| 🗺 Map | `map` | A year slider map. Borders redraw as you drag, with **Alternate**, **Real history** and **Split** views |
| Real vs. alt | `compare` | Our timeline and the alternate one side by side |
| Butterfly effect | `butterfly` | A tree of knock-on effects from the point of divergence |
| Artifacts | `artifacts` | Newspaper front pages, flags and lists (leaders, winners…) |
| 🎬 Script | `script` + everything above | A narrated YouTube script with map cues, a 60-second Short, a teleprompter |
| 🧵 Threads | `threads` | Branches off the alternate timeline, each with its own map (test page only for now) |

Every part is optional. The Script tab works even without `world.json`: it builds a script from the scenario's timeline files.
Look at `scenarios/us-victory-war-of-1812/world.json` for a complete example.

## map

```json
"map": {
  "title": "North America, 1807–1820",
  "start": 1807, "end": 1820, "step": 1,
  "view": { "center": [52, -35], "zoom": 2.5 },
  "bases": [
    { "from": 1807, "file": "data/basemaps/world_1800.geojson", "label": "real borders of 1800" },
    { "from": 1815, "file": "data/basemaps/world_1815.geojson", "label": "real borders of 1815" }
  ],
  "regions": "regions.geojson",
  "merge":  { "UK": "British Empire", "Canada": "British Empire" },
  "colors": { "United States": "#5b8ee0", "British Empire": "#c8463d" },
  "changes": [
    { "t": 1811, "region": "upper-canada", "owner": "US-occupied Canada" },
    { "t": 1814, "regions": ["upper-canada", "lower-canada"], "owner": "United States" }
  ],
  "events": [
    { "t": 1811, "title": "The US takes southern Canada", "text": "Longer description", "at": [43.65, -79.38] }
  ],
  "realEvents": [ { "t": 1812, "title": "The War of 1812 begins", "text": "…" } ]
}
```

- **Years:** `start`/`end`/`step`, or a list in `times` (use negative numbers for BC). `labels` renames a step, e.g. `{ "1": "Oct 1942" }`.
- **bases:** the real historical map to draw under everything; the last one whose `from` is at or before the current year is used. Available years are in `data/basemaps/`.
- **regions:** a GeoJSON file of the areas your scenario changes; each feature needs an `id` (and a `name`). Make it with `tools/build_maps.py` from `regionDefs`, or draw it on [geojson.io](https://geojson.io).
- **changes:** from year `t`, recolor `region`/`regions` as `owner`. Optional `until` (the year it stops), and `view`: `"alt"` (default), `"real"` or `"both"`. Use `"owner": "real"` to hand a region back to the real map.
- **merge / colors:** group the base map's names into one power (e.g. Canada → British Empire) and pick colors. Anything without a color gets one automatically.
- **Options:** `"baseStyle": "muted"` greys out the real map (good for World Cups or pandemics); `"labelBy": "region"` labels regions by name; `"mode": "states"` with `"regions": "data/us-states.geojson"` makes an election map; `tallies` shows electoral votes per year; `legend`, `speed`, `labelMin`, `note`.

## compare

```json
"compare": { "pod": 1807, "podLabel": "Denmark refuses Napoleon", "rows": [
  { "t": 1806, "same": true, "text": "Before the split: shared history" },
  { "t": 1807, "real": "What really happened", "alt": "What happens instead", "key": true }
]}
```

`key: true` marks the beats used in the 60-second Short.

## butterfly

```json
"butterfly": { "nodes": [
  { "id": "pod", "year": 1807, "title": "Denmark refuses Napoleon", "big": true },
  { "id": "uswar", "parent": "pod", "year": 1810, "title": "America declares war early", "text": "optional detail" }
]}
```

## artifacts

```json
"artifacts": {
  "papers": [ { "t": 1814, "masthead": "The New-York Evening Post", "city": "New York", "date": "1814", "price": "6 Cents",
                "headline": "Canada Is Ours", "deck": "Subheadline", "columns": [ { "head": "Story", "text": "…" } ] } ],
  "flags":  [ { "name": "United States", "years": "1814", "blurb": "…",
                "stripes": { "n": 13, "colors": ["#b22234", "#ffffff"] }, "canton": { "color": "#3c3b6e", "stars": 17 } } ],
  "lists":  [ { "title": "Presidents", "columns": ["Years", "Alternate", "Real"], "rows": [["1961–1969", "**Nixon**", "Kennedy / Johnson"]] } ]
}
```

Flags are drawn from a description: `bands` (with `dir` `"h"` or `"v"`), `stripes`, `field`, `canton` (with `stars` or `emblem`), `cross` (Nordic), `saltire`, `triangle`, `disc`, `ring` and `emblem` (any text or symbol).

## script

```json
"script": { "hook": "Cold open line", "outro": "Sign-off line", "title": "optional video title" }
```

The rest of the script is written for you from the other sections, with `[MAP]` and `[ON SCREEN]` cues.

## threads

Each thread changes one more thing and follows where it leads. On the Map tab you can switch between threads.

```json
"threads": {
  "main": { "title": "The Fourteenth State", "summary": "What the other tabs show", "outcome": "Where it ends up" },
  "list": [
    { "id": "republic-of-quebec", "from": "main", "year": 1794, "title": "Republic of Quebec",
      "question": "What if Canada left the Union during the French Revolution?",
      "summary": "…", "outcome": "…",
      "beats":   [ { "t": 1794, "title": "Quebec leaves the Union", "text": "…" } ],
      "changes": [ { "t": 1794, "region": "quebec", "owner": "Republic of Quebec" } ],
      "events":  [ { "t": 1794, "title": "Quebec leaves the Union", "at": [46.81, -71.21] } ],
      "colors":  { "Republic of Quebec": "#5fb7a8" } }
  ]
}
```

- A thread keeps its parent's map changes and events from before `year`, then uses its own. Set `"keepParent": true` to keep the parent's later ones too.
- `from` can be another thread's `id`, so threads can split again.
- Election maps can give a thread its own `tallies`, like `{ "1916": "Wilson 266 · Hughes 210" }`.
- To list a scenario on the American Threads page, add its folder name to `forks` in `data/american-threads.json`.

