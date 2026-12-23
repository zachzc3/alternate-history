# Alternate History

A collection of "what if?" alternate history scenarios, worldbuilding notes, tournament brackets, short stories, and point-of-divergence (POD) ideas.

## Scenarios

| Scenario | POD / Premise | Era |
| --- | --- | --- |
| [**1986 USA World Cup**](scenarios/1986-usa-world-cup/README.md) | 1974 IOC vote swap puts the 1980 Olympics in LA, giving FIFA proof to award the 1986 World Cup to the US. | Cold War (1974–1986+) |
| [**American Imperial Empire**](scenarios/american-imperial-empire/README.md) | Harsher British/Quebec tensions after 1763 birth an expansionist, imperial United States (multiple draft timelines, 1763–1803). | American Revolution (1763–1803) |
| [**US Victory in the War of 1812**](scenarios/us-victory-war-of-1812/README.md) | A wider Nordic front keeps Britain tied down against Napoleon; the US annexes Canada by 1814. | Napoleonic Wars (1807–1820) |
| [**An American Lost in Paris**](scenarios/an-american-lost-in-paris/README.md) | The Anglosphere Divide sends the US into WWI alongside the Central Powers — leaving an American soldier in occupied Paris. | World War I (1916+) |
| [**Hitler Flu**](scenarios/hitler-flu/README.md) | A catastrophic pandemic erupts in occupied Anhui, China in October 1942, killing over 756 million by April 1943. | World War II (1942–1943) |
| [**Julius Caesar Not Assassinated**](scenarios/julius-caesar-not-assassinated/README.md) | Caesar skips the Senate on the Ides of March, 44 BC, then conquers Dacia, Mesopotamia and Germania to the Elbe. | Late Roman Republic (44 BC – AD 100) |
| [**Russia Stays in North America**](scenarios/russia-stays-in-north-america/README.md) | Russia refuses to sell Alaska in 1867; after 1922 it becomes a White Russian state, a "Russian Taiwan" in America. | 19th Century to Modern (1867–2010) |
| [**Nixon Wins 1960**](scenarios/nixon-wins-1960/README.md) | Nixon carries Illinois, Texas and Missouri; Castro falls, JFK lives, and Bobby Kennedy wins in 1968. | Cold War (1960–1976) |
| [**Canada Joins the Revolution**](scenarios/canada-joins-the-revolution/README.md) | The 1775 attack on Quebec City succeeds, and Canada becomes the fourteenth state. | American Revolution (1775–1880) |
| [**Napoleon Keeps Louisiana**](scenarios/napoleon-keeps-louisiana/README.md) | Victor's army reaches New Orleans in 1803, and Louisiana stays French; Napoleon III sells the Plains in 1859. | Napoleonic Era to Civil War (1800–1880) |
| [**Mexico Keeps the Southwest**](scenarios/mexico-keeps-the-southwest/README.md) | Santa Anna wins at Buena Vista in 1847, and the gold rush happens in Mexican California. | Mexican–American War (1845–1910) |
| [**Independent Deseret**](scenarios/independent-deseret/README.md) | The Utah War ends with an independent Republic of Deseret, where the golden spike is driven in 1869. | Antebellum West (1849–1920) |
| [**Reconstruction Endures**](scenarios/reconstruction-endures/README.md) | Grant sends troops to Mississippi in 1875; there's no Compromise of 1877, and four states are never "redeemed." | Reconstruction and the Gilded Age (1868–1900) |
| [**Roosevelt Wins 1912**](scenarios/roosevelt-wins-1912/README.md) | Taft drops out and backs the Bull Moose; Roosevelt takes the US into the war in 1915. | Progressive Era (1912–1920) |

## Ideas Backlog

- [Master Ideas List](ideas/README.md) — 50 point-of-divergence concepts from the original Google My Maps *"Ideas"* board
- [Short Story Concepts](ideas/short-story-concepts.md) — 22 named short story pitches from `Ideas.docx` & `Idea Map.kmz` (with map coordinates)
- [Ideas by Era](ideas/by-era.md) — Organized from Antiquity to the Modern Era
- [Ideas by Region](ideas/by-region.md) — Organized across world regions

## Repository Structure

```text
alternate-history/
├── ideas/
│   ├── README.md
│   ├── by-era.md
│   ├── by-region.md
│   └── short-story-concepts.md
├── scenarios/
│   ├── 1986-usa-world-cup/
│   ├── american-imperial-empire/
│   ├── an-american-lost-in-paris/
│   ├── hitler-flu/
│   ├── julius-caesar-not-assassinated/
│   ├── nixon-wins-1960/
│   ├── russia-stays-in-north-america/
│   └── us-victory-war-of-1812/
├── templates/
│   ├── scenario-template.md
│   └── world-template.md
├── data/                 (base maps and US state outlines for the map tab)
├── tools/build_maps.py   (rebuilds map data)
└── backups/              (earlier versions of the site)
```

## Website

This repo is also a website (`index.html` + `assets/`). It reads these markdown files directly, so there's no build step. Edit or add markdown and the site updates.

- **Preview locally:** in this folder run `python -m http.server 8000`, then open http://localhost:8000. (Opening `index.html` directly from disk won't work, because browsers block it from reading the markdown files.)
- **Publish:** on GitHub, go to **Settings → Pages → Build and deployment**, pick **Deploy from a branch**, then `main` / `(root)`. The site goes live at `https://zachzc3.github.io/alternate-history/`.
- **How content shows up:**
  - A new scenario appears once it's added to the **Scenarios** table above. Its tabs come from the files listed in its own `README.md`.
  - Ideas come from `ideas/README.md`, `by-era.md` and `by-region.md`.
  - Story map pins come from the coordinates column in `ideas/short-story-concepts.md`.
  - A scenario's **Map, Real vs. alt, Butterfly effect, Artifacts and Script** tabs come from its `world.json`. See [`templates/world-template.md`](templates/world-template.md). The **Atlas** page lists every scenario with a map. A scenario's **Threads** tab shows branches off its alternate timeline, and the **American Threads** page hangs every American scenario off the real US timeline (`data/american-threads.json`).
  - Map regions are built with `python3 tools/build_maps.py` (needs `pip install shapely`). Real borders come from [historical-basemaps](https://github.com/aourednik/historical-basemaps) (GPL-3.0).
- **Test page:** `beta.html` loads the same site, for trying changes before they go live. Scenarios listed in `data/beta-scenarios.md` show up only there.

## Starting a New Scenario

Copy [`templates/scenario-template.md`](templates/scenario-template.md) into `scenarios/<scenario-slug>/README.md` to flesh out any idea from the backlog.
