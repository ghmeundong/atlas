import './style.css'
import { getHealth } from './api.js'

const app = document.querySelector('#app')

app.innerHTML = `
  <header class="top-bar">
    <div>ATLAS Candidate Summary</div>
    <div class="top-actions">
      <button type="button">Save</button>
      <button type="button">Export</button>
    </div>
  </header>
  <main class="workspace">
    <aside class="left-panel">
      <section class="image-panel" aria-label="Input image">
        <div id="drop-zone">Select a photo or drop it here</div>
      </section>
      <section class="evidence-log" aria-label="Evidence timeline">
        <h2>Evidence Timeline</h2>
        <div id="evidence-list">No evidence yet.</div>
      </section>
    </aside>

    <section class="center-panel">
      <div id="map" aria-label="Map">Map area</div>
      <div class="input-area">
        <div id="tool-input">Tool input area</div>
        <button type="button">Run</button>
      </div>
    </section>

    <aside class="tool-panel">
      <h2>Tool Recommendations</h2>
      <div id="tool-list">Waiting for tool registry</div>
    </aside>
  </main>
`

getHealth()
  .then((status) => {
    document.querySelector('.top-bar').dataset.core = status.status
  })
  .catch(() => {
    document.querySelector('.top-bar').dataset.core = 'offline'
  })
