import './style.css'
import { getHealth, uploadPhoto } from './api.js'
import { initializeAtlasMap } from './map.js'
import { createLogTerminal, createCommandTerminal } from './terminal.js'

const app = document.querySelector('#app')

app.innerHTML = `
  <header class="top-bar">
    <div id="candidate-summary">ATLAS: Location unknown</div>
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
      <h2>Tool Recommendations</h2>
      <div id="tool-list">Waiting for tool registry</div>
    </aside>
  </main>
  <div class="photo-modal" id="photo-modal" hidden>
    <img id="photo-modal-image" alt="Enlarged selected photo">
  </div>
`

const summary = document.querySelector('#candidate-summary')
const evidenceLog = createLogTerminal(document.querySelector('#evidence-list'))

const commandTerminal = createCommandTerminal(
  document.querySelector('#tool-input'),
  (command) => {
    evidenceLog.log(`COMMAND: ${command}`)
    commandTerminal.write('\x1b[90mCommand queued for tool registry.\x1b[0m')
  },
)

const atlasMap = initializeAtlasMap(document.querySelector('#map'), (candidate) => {
  if (!candidate.lat || !candidate.lon) {
    summary.textContent = 'ATLAS: Location unknown'
    return
  }

  const candidateText = `ATLAS: ${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} · ${candidate.radius ? `${(candidate.radius / 1000).toFixed(1)} km radius` : 'Unknown radius'} · ${candidate.confidence}`
  summary.textContent = candidateText
  evidenceLog.log(`${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} - manual candidate selected`, 'success')
})

const centerPanel = document.querySelector('.center-panel')
const inputArea = document.querySelector('#input-area')
const resizer = document.querySelector('#terminal-resizer')
const collapseButton = document.querySelector('#terminal-collapse')
const maximizeButton = document.querySelector('#terminal-maximize')
const dropZone = document.querySelector('#drop-zone')
const dropZoneLabel = document.querySelector('#drop-zone-label')
const photoInput = document.querySelector('#photo-input')
const photoPreview = document.querySelector('#photo-preview')
const leftPanel = document.querySelector('.left-panel')
const imagePanel = document.querySelector('.image-panel')
const photoModal = document.querySelector('#photo-modal')
const photoModalImage = document.querySelector('#photo-modal-image')

let previewUrl = null
let photoUploaded = false

function fitLeftPanelToPhoto() {
  if (!photoPreview.naturalWidth || !photoPreview.naturalHeight) return

  const leftPanelWidth = leftPanel.clientWidth
  const workspaceHeight = leftPanel.clientHeight
  const photoRatio = photoPreview.naturalWidth / photoPreview.naturalHeight
  const aspectHeight = leftPanelWidth / photoRatio
  const imageHeight = Math.round(Math.max(140, Math.min(workspaceHeight * 0.72, aspectHeight)))

  leftPanel.style.gridTemplateRows = `${imageHeight}px minmax(0, 1fr)`
  evidenceLog.log(`Photo aspect: ${photoPreview.naturalWidth} x ${photoPreview.naturalHeight}`, 'info')
}

async function selectPhoto(file) {
  if (!file || photoUploaded) {
    if (photoUploaded) evidenceLog.log('A photo is already uploaded. Reload to upload another photo.', 'info')
    return
  }

  if (!file.type.startsWith('image/')) {
    evidenceLog.log('Upload rejected: selected file is not an image', 'error')
    return
  }

  if (previewUrl) URL.revokeObjectURL(previewUrl)
  previewUrl = URL.createObjectURL(file)
  photoPreview.src = previewUrl
  photoPreview.onload = fitLeftPanelToPhoto
  photoPreview.hidden = false
  dropZoneLabel.hidden = true
  evidenceLog.log(`Uploading: ${file.name}`, 'info')

  try {
    const result = await uploadPhoto(file)
    evidenceLog.log(`Photo uploaded: ${result.savedName}`, 'success')
    photoUploaded = true
    dropZone.disabled = true
    dropZone.classList.add('locked')
    imagePanel.classList.add('uploaded')
  } catch (error) {
    evidenceLog.log(error.message, 'error')
    photoPreview.hidden = true
    dropZoneLabel.hidden = false
  }

  fitLeftPanelToPhoto()
}

dropZone.addEventListener('click', () => {
  if (!photoUploaded) photoInput.click()
})
dropZone.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && !photoUploaded) {
    event.preventDefault()
    photoInput.click()
  }
})
photoInput.addEventListener('change', () => {
  if (!photoUploaded) selectPhoto(photoInput.files[0])
})

dropZone.addEventListener('dragover', (event) => {
  event.preventDefault()
  if (!photoUploaded) dropZone.classList.add('dragging')
})

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragging')
})

dropZone.addEventListener('drop', (event) => {
  event.preventDefault()
  dropZone.classList.remove('dragging')
  if (!photoUploaded) selectPhoto(event.dataTransfer.files[0])
})

let terminalHeight = 180
let previousHeight = terminalHeight

function setTerminalHeight(height) {
  terminalHeight = Math.max(72, Math.min(window.innerHeight - 140, height))
  centerPanel.style.setProperty('--terminal-height', `${terminalHeight}px`)
}

collapseButton.addEventListener('click', () => {
  if (terminalHeight > 72) {
    previousHeight = terminalHeight
    setTerminalHeight(72)
  } else {
    setTerminalHeight(previousHeight)
  }
})

maximizeButton.addEventListener('click', () => {
  const targetHeight = terminalHeight > window.innerHeight * 0.6
    ? previousHeight
    : window.innerHeight - 140

  if (terminalHeight <= window.innerHeight * 0.6) {
    previousHeight = terminalHeight
  }

  setTerminalHeight(targetHeight)
})

resizer.addEventListener('pointerdown', (event) => {
  event.preventDefault()
  resizer.setPointerCapture(event.pointerId)

  const startY = event.clientY
  const startHeight = terminalHeight

  const move = (moveEvent) => {
    setTerminalHeight(startHeight + (startY - moveEvent.clientY))
  }

  const stop = () => {
    resizer.removeEventListener('pointermove', move)
    resizer.removeEventListener('pointerup', stop)
  }

  resizer.addEventListener('pointermove', move)
  resizer.addEventListener('pointerup', stop)
})

window.addEventListener('resize', () => {
  if (!photoPreview.hidden) fitLeftPanelToPhoto()
})

getHealth()
  .then((status) => {
    document.querySelector('.top-bar').dataset.core = status.status
    evidenceLog.log(`Python core status: ${status.status}`, 'success')
  })
  .catch(() => {
    document.querySelector('.top-bar').dataset.core = 'offline'
    evidenceLog.log('Python core is offline', 'error')
  })

function openPhotoModal() {
  if (!photoUploaded || photoPreview.hidden) return
  photoModalImage.src = photoPreview.src
  photoModal.hidden = false
}

function closePhotoModal() {
  photoModal.hidden = true
  photoModalImage.removeAttribute('src')
}

photoPreview.addEventListener('click', (event) => {
  event.stopPropagation()
  openPhotoModal()
})

photoModal.addEventListener('click', (event) => {
  if (event.target === photoModal) closePhotoModal()
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !photoModal.hidden) closePhotoModal()
})
