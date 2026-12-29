# Dragging with the middle button (29 December 2026)

*   Point 10 of the upcoming changes. The rule is `middlePanY` in `src/ui/Timeline.tsx`. The left button drags freely, as before.
*   All cards fit: no way up or down. Some are out of sight: the way leads to the nearest place that shows all, never further out.
*   Cards do not fit: from the highest card at the top edge to the lowest at the bottom edge, 16 px room. A pinned axis stays
    the end of its side.
*   The step is at the end of `scripts/e2e.mjs`. For cards that do not fit it adds entries: a window made lower in a test did
    not change the height of the page.
