# Publisher county maps

In the state workspace, choose a presidential election year, **3D votes** and
**President**. Select a county if it should be highlighted on load. Open
**Embed this map** and copy the code. It points to the public site, never a
preview hostname. The control appears only when county totals join the map.

Example for a publisher on HTTPS:

```html
<iframe title="Wisconsin 2024 presidential votes by county"
  src="https://www.civicresultmaps.org/embed/map?state=WI&amp;year=2024&amp;mode=votes-3d&amp;fips=55025"
  width="100%" height="680" loading="lazy" referrerpolicy="no-referrer"
  style="border:0"></iframe>
```

The state, presidential contest, mode and year are fixed. The supported years
are 2012, 2016, 2020 and 2024; optional five-digit FIPS must belong to the state.
The view reads the current public snapshot, not a frozen historical archive.
It never substitutes another election when the selected year has no county
results. Readers can select a county with a click, Enter or Space, clear with
Escape, inspect source links, or open the same selection in the full map.

Only the standalone map permits cross-origin framing by HTTPS publishers.
It does not mount the site shell, analytics scripts or layout visitor cookie.
The parent workspace can record the allowlisted copy action. Publisher-side
interactions are not reported back to the parent or counted as workspace actions.
Keep attribution, coverage notes and links visible; allow scrolling in the
frame at narrow widths.

Run the compiled Playwright checks in `publisher-embed.spec.ts` and
`county-vote-map.spec.ts` for the framing policy, keyboard use, missing inputs,
county deep links and copy fallback.
