export function renderShell(root) {
  root.innerHTML = `
  <header class="top-bar">
    <div id="candidate-summary">ATLAS: Location unknown</div>
    <div class="top-actions">
      <button type="button" id="export-result" title="Export analysis as JSON" disabled>Export JSON</button>
    </div>
  </header>
  <main class="workspace">
    <aside class="left-panel">
      <section class="image-panel" aria-label="Input image">
        <div id="drop-zone" class="drop-zone" role="button" tabindex="0" aria-label="Select or drop a photo">
          <span id="drop-zone-label">Select a photo or drop it here</span>
        </div>
        <input id="photo-input" type="file" accept="image/jpeg,image/png,image/webp,image/tiff" hidden>
        <img id="photo-preview" alt="Selected photo preview" hidden>
      </section>
      <section class="evidence-log" aria-label="Evidence timeline">
        <div id="evidence-list" class="terminal-host"></div>
      </section>
    </aside>

    <section class="center-panel">
      <div id="map" aria-label="Map"></div>
      <section class="input-area" id="input-area" aria-label="User input terminal">
        <div class="terminal-resizer" id="terminal-resizer" role="separator" aria-orientation="horizontal" aria-label="Resize terminal panel"></div>
        <header class="terminal-titlebar">
          <div class="terminal-tab active">TERMINAL</div>
          <div class="terminal-actions">
            <button type="button" id="terminal-collapse" title="Collapse terminal panel">−</button>
            <button type="button" id="terminal-maximize" title="Toggle terminal size" aria-label="Toggle terminal size"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M5 1H1V5M9 1H13V5M13 9V13H9M5 13H1V9" stroke="currentColor" stroke-width="1.25" stroke-linecap="square"/></svg></button>
          </div>
        </header>
        <div id="tool-input" class="terminal-host"></div>
      </section>
    </section>

    <aside class="tool-panel">
      <section class="tool-section">
        <h2>Tools</h2>
        <div id="tool-list">Waiting for analysis</div>
      </section>
      <section class="candidate-section">
        <h2>Candidates</h2>
        <div id="candidate-list">No candidates</div>
      </section>
    </aside>
  </main>
  <div class="photo-modal" id="photo-modal" hidden role="dialog" aria-modal="true" aria-label="Enlarged selected photo">
    <img id="photo-modal-image" alt="Enlarged selected photo">
  </div>
`
}