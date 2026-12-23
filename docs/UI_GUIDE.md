# ATLAS UI Guide

## Visual style

- Keep the interface dark, compact, and work-focused. Use charcoal surfaces, muted text, and thin gray separators.
- Keep corners square. Prefer flat surfaces over decorative cards, shadows, or rounded controls.
- Use amber for active prompts and warnings, blue for map selection and focus, and restrained green/red for result states.
- Use the existing monospace typography for map tools, terminal output, and dense operational details.

## Controls and interaction

- Use compact controls with clear labels. Icon controls should have accessible names and a visible hover/focus state.
- Keep button borders absent where the control is an icon or a flat map action; use background and text contrast for hover feedback.
- Map Layers and navigation controls can be dragged inside the map. Prevent them from overlapping, and keep the Map Layers panel collapsible.
- Keep map labels anchored to geographic coordinates while upright relative to the screen.

## Map and privacy

- Keep candidate, evidence, contradiction, and camera-direction overlays visually distinct from the base map.
- Request an external vector map only after explicit consent. The viewed region is sent to OpenFreeMap; hide the activation control after the map is enabled.
- Preserve map-provider attribution when changing the base style.

## Styling values

- Reuse the color custom properties in `src/style.css` (`--app-black`, `--panel-black`, `--line`, `--text`, and related tokens).
- Add a CSS custom property when a visual value is reused; avoid introducing one-off colors or spacing values without a clear need.