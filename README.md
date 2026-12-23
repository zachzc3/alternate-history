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
│   └── us-victory-war-of-1812/
└── templates/
    └── scenario-template.md
```

## Website

This repo is also a website (`index.html` + `assets/`). It reads these markdown files directly, so there's no build step. Edit or add markdown and the site updates.

- **Preview locally:** in this folder run `python -m http.server 8000`, then open http://localhost:8000. (Opening `index.html` directly from disk won't work, because browsers block it from reading the markdown files.)
- **Publish:** on GitHub, go to **Settings → Pages → Build and deployment**, pick **Deploy from a branch**, then `main` / `(root)`. The site goes live at `https://zachzc3.github.io/alternate-history/`.
- **How content shows up:**
  - A new scenario appears once it's added to the **Scenarios** table above. Its tabs come from the files listed in its own `README.md`.
  - Ideas come from `ideas/README.md`, `by-era.md` and `by-region.md`.
  - Story map pins come from the coordinates column in `ideas/short-story-concepts.md`.

## Starting a New Scenario

Copy [`templates/scenario-template.md`](templates/scenario-template.md) into `scenarios/<scenario-slug>/README.md` to flesh out any idea from the backlog.
