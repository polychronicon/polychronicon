# A dropped line makes a card (30 December 2026)

"Create from a dropped connection" (`dropToCreate`, `src/ui/settings.ts`) is on as standard. Before, it was off, so a writer who never
opened Settings dropped a line on an empty spot and nothing happened. The tests had ticked the setting themselves, so none saw it.

Two faults came up in the check of the box for the title, and are repaired (`Timeline.tsx`):

*   A line let go outside the timeline, such as on the details panel, opened the box, and the card would have stood out of sight. The box now opens only for a line
    let go on the timeline.
*   A right click in the box closed it, and what was typed was lost. It now stays.

The checks are in `scripts/e2e-interactions.mjs`: part 5 does not touch the setting, and part 13 switches it off and restarts the app.

## Choices

*   **A saved "off" stays off.** Settings are saved all together, so whoever changed any other setting in 1.0.1 has a saved `false`, though they may never have
    chosen it. The app cannot tell that from a real choice. The other way was to switch it on once for everybody: a writer who did switch it off would get the box
    again.
*   **Left as it was:** a line let go on the badge of the scale, on the era strip or on the dot of a connection counts as an empty spot, and a click outside the
    timeline leaves the box open.
