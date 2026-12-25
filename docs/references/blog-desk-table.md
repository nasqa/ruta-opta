# Reference ledger: the desk's list (2026-12-24)

Brief: the list of posts where writers and editors administer the blog; goal: see every fact of many posts at once, change how they are seen without precision or surprises.
Refero calls used: 3 (budget 20). The ids are Refero screen ids. No images are kept here.

## References kept

| # | Source | What it does | Take | Avoid |
|---|---|---|---|---|
| 1 | Refero, Airtable `3e4ec6e2-d13d-4705-a29c-33e6a618c7cf` | The grid is the window; headers and first column stay | One scrolling box, sticky headers and name | Lines between all the cells |
| 2 | Refero, Macaw `e30e0d18-7d5d-4ab6-9ac9-0ae5e66c842d`, Dub `f6b579f5-e874-4e80-abcc-2c815d4747d1` | Range, total, size and arrows in one quiet row under the table | "1–25 de 132", size, two arrows | Numbered pages for a short list |
| 3 | Refero, Intercom `b592776d-3f39-4fe1-8e15-4c5be966233a`, Linear `58ac6637-2009-4f3e-86c3-382b0dbfd942`, Metaview `bbdb22c4-123f-4729-a427-c6935fc8990b` | States as pills with an icon; short dates | Pill, one line a row, short date | Colour alone for a state |
| 4 | Refero, Weights & Biases `1ff391d4-ba59-4433-baa2-080dfc71fb50` | Headers cut by narrow columns | Nothing | A header that is not whole |
| 5 | [AG Grid, column moving](https://www.ag-grid.com/javascript-data-grid/column-moving/) and [MUI X, column ordering](https://mui.com/x/react-data-grid/column-ordering/) | Columns move while one is dragged; AG Grid also gives up with Escape | The others make room live; Escape | A ghost apart from its column |
| 6 | [Primer, relative time](https://primer.style/product/components/relative-time/guidelines/), [Atlassian, date and time](https://atlassian.design/foundations/content/date-time) | Relative while recent, absolute after, the whole date on demand | Year only when it is not this one | Relative words for an old date |
| 7 | [PatternFly, truncation](https://www.patternfly.org/content-design/grammar/truncation/), [HPE, data table](https://design-system.hpe.design/components/datatable) | Cut at the end, with the whole text in a tooltip | Ellipsis on names; the tooltip only when cut | Cutting headers, states or figures |
| 8 | [Carbon, pagination](https://carbondesignsystem.com/building-blocks/core/components/pagination/guidelines), [Primer, data table](https://primer.github.io/design/components/data-table/) | Size, range of total, previous and next | The same, always in sight | A page number to type |

## Decisions

1. **One box scrolls and one grid holds headers and rows**, so a header cannot be apart from its column (refs 1 and 4).
2. **All the columns by default.** Where they do not fit, the list goes sideways under its titles; a phone's card leaves three out.
3. **The dragged column is the mark** (ref 5): dimmed, it follows the pointer, and the free place is where it lands.
4. **Dates** (ref 6): relative today and yesterday, then day and month, and the year when it is not this one; when a post was published is always a day.
5. **What is cut says so and can be read by keyboard** (ref 7). A cell that is whole is not a stop of the Tab key.
6. **Widths are automatic; the edge between two headers is the exception.** The column before the edge changes, as in a spreadsheet ([MUI X, column dimensions](https://mui.com/x/react-data-grid/column-dimensions/), [AG Grid, column sizing](https://www.ag-grid.com/javascript-data-grid/column-sizing/)), and the title takes or gives the difference when it is let go.
7. **Paging in the browser** (ref 8), with the page and the filter in the address. The measurements and the limit are in `apps/blog/AGENTS.md`.
