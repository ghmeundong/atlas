import './style.css'
import { analyzePhoto, getHealth, runConfirmTool, uploadPhoto } from './api.js'
import { initializeAtlasMap } from './map.js'
import { createLogTerminal, createCommandTerminal } from './terminal.js'

const app = document.querySelector('#app')

app.innerHTML = `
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
        <h2>Tool Recommendations</h2>
        <div id="tool-list">Waiting for analysis</div>
      </section>
      <section class="candidate-section">
        <h2>Candidate Board</h2>
        <div id="candidate-list">No candidates</div>
      </section>
    </aside>
  </main>
  <div class="photo-modal" id="photo-modal" hidden role="dialog" aria-modal="true" aria-label="Enlarged selected photo">
    <img id="photo-modal-image" alt="Enlarged selected photo">
  </div>
`

const summary = document.querySelector('#candidate-summary')
const toolList = document.querySelector('#tool-list')
const candidateList = document.querySelector('#candidate-list')
const exportButton = document.querySelector('#export-result')
const evidenceLog = createLogTerminal(document.querySelector('#evidence-list'))
let currentAnalysis = null

const commandTerminal = createCommandTerminal(
  document.querySelector('#tool-input'),
  (command) => handleTerminalCommand(command),
)

const atlasMap = initializeAtlasMap(document.querySelector('#map'), (candidate) => {
  if (candidate.lat === null || candidate.lon === null) {
    summary.textContent = 'ATLAS: Location unknown'
    return
  }

  const candidateText = `ATLAS: ${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} · ${candidate.radius < 1000 ? `${Math.round(candidate.radius)} m` : `${(candidate.radius / 1000).toFixed(1)} km`} radius · ${candidate.confidence}`
  summary.textContent = candidateText
  if (candidate.source === 'manual') {
    evidenceLog.log(`${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} - manual candidate selected`, 'success')
  }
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
let uploadedSavedName = null

const stageLabels = {
  completed: 'Completed',
  running: 'Running',
  available: 'Available',
  unavailable: 'Unavailable',
  failed: 'Failed',
  no_candidates: 'No candidates',
}

function renderToolCards(analysis) {
  const tools = analysis?.recommendations ?? [
    { id: 'exif', name: 'EXIF Metadata', category: 'metadata', summary: 'Extract GPS and capture metadata locally.', status: 'available' },
    { id: 'geoclip', name: 'GeoCLIP Global + Korea', category: 'candidate generation', summary: 'Rank global locations and refine likely Korean candidates.', status: 'available' },
  ]
  const errors = analysis?.stage_errors ?? {}

  toolList.replaceChildren(...tools.map((tool) => {
    const status = analysis?.stages?.[tool.id] ?? tool.status
    const article = document.createElement('article')
    article.className = `tool-card state-${status}`
    const heading = document.createElement('div')
    heading.className = 'tool-card-heading'
    const name = document.createElement('strong')
    name.textContent = tool.name
    const state = document.createElement('span')
    state.textContent = stageLabels[status] ?? status
    heading.append(name, state)

    const description = document.createElement('p')
    description.textContent = tool.summary
    const detail = document.createElement('p')
    detail.className = 'tool-card-detail'
    detail.textContent = errors[tool.id] ?? `${tool.network ? 'Network tool' : 'Local tool'} · ${tool.category}`
    article.append(heading, description, detail)

    if (tool.network && uploadedSavedName && !['completed', 'running'].includes(status)) {
      const runButton = document.createElement('button')
      runButton.type = 'button'
      runButton.className = 'tool-run-button'
      runButton.textContent = 'Review and run'
      runButton.addEventListener('click', () => openConfirmReview(tool, article))
      article.append(runButton)
    }

    return article
  }))
}

function tokenizeCommand(command) {
  const tokens = []
  const pattern = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^']*)'|([^\s]+)/g
  let match
  while ((match = pattern.exec(command)) !== null) {
    if (match[1] !== undefined) tokens.push(match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'))
    else if (match[2] !== undefined) tokens.push(match[2])
    else tokens.push(match[3])
  }
  return tokens
}

async function handleTerminalCommand(command) {
  evidenceLog.log(`COMMAND: ${command}`)
  const tokens = tokenizeCommand(command)
  if (tokens[0] !== 'atlas' || tokens[1] !== 'tool') {
    commandTerminal.write('\x1b[90mUsage: atlas tool ocr_poi --text "text" --privacy-approved [--lat lat --lon lon]\x1b[0m')
    return
  }

  const toolId = tokens[2]
  if (!['ocr_poi', 'facility_id_lookup'].includes(toolId)) {
    commandTerminal.write(`\x1b[31mUnknown tool: ${toolId || '(missing)'}\x1b[0m`)
    return
  }

  let text = ''
  let privacyApproved = false
  let lat = currentAnalysis?.result?.lat ?? null
  let lon = currentAnalysis?.result?.lon ?? null
  for (let index = 3; index < tokens.length; index += 1) {
    if (tokens[index] === '--text') text = tokens[index + 1] ?? ''
    if (tokens[index] === '--privacy-approved') privacyApproved = true
    if (tokens[index] === '--lat') lat = Number(tokens[index + 1])
    if (tokens[index] === '--lon') lon = Number(tokens[index + 1])
  }

  if (!uploadedSavedName || !currentAnalysis) {
    commandTerminal.write('\x1b[31mUpload and analyze a photo first.\x1b[0m')
    return
  }
  if (!text.trim()) {
    commandTerminal.write('\x1b[31mSearch text is missing. Review OCR text and add --text.\x1b[0m')
    return
  }
  if (!privacyApproved) {
    commandTerminal.write('\x1b[31mPrivacy review is required. Add --privacy-approved.\x1b[0m')
    return
  }

  const tool = { id: toolId, name: toolId === 'ocr_poi' ? 'OCR + POI Search' : 'Facility ID Pattern Match' }
  await executeConfirmTool(tool, text, lat, lon)
}

function openConfirmReview(tool, article) {
  if (!uploadedSavedName || !currentAnalysis) {
    evidenceLog.log('Upload and analyze a photo before running a network tool.', 'error')
    return
  }

  const ocrText = currentAnalysis.ocr?.text || ''
  const text = tool.id === 'facility_id_lookup'
    ? ocrText
    : currentAnalysis.ocr?.sign_names?.join(' ') || ocrText
  const lat = currentAnalysis.result?.lat
  const lon = currentAnalysis.result?.lon
  const encodedText = JSON.stringify(text)
  const locationArgs = lat !== null && lat !== undefined && lon !== null && lon !== undefined
    ? ` --lat ${lat} --lon ${lon}`
    : ''
  const command = `atlas tool ${tool.id}${text ? ` --text ${encodedText}` : ''} --privacy-approved${locationArgs}`

  setTerminalHeight(Math.max(terminalHeight, 220))
  evidenceLog.log(`Prepared terminal command: ${command}`, 'info')
  commandTerminal.write('\x1b[90mReview OCR text, then press Enter to execute.\x1b[0m')
  commandTerminal.setCommand(command)
}

async function executeConfirmTool(tool, text = '', lat = null, lon = null) {
  if (!uploadedSavedName || !currentAnalysis) return

  evidenceLog.log(`Running approved tool: ${tool.name}`, 'info')
  try {
    const result = await runConfirmTool(uploadedSavedName, tool.id, {
      text,
      lat: lat ?? currentAnalysis.result?.lat,
      lon: lon ?? currentAnalysis.result?.lon,
      privacyApproved: true,
    })
    currentAnalysis = result
    exportButton.disabled = false
    renderToolCards(result)
    renderCandidateBoard(result)
    atlasMap.setResult(result.result, result.evidence)

    for (const query of result.confirm?.queries ?? []) {
      evidenceLog.log(`POI query: ${query}`, 'info')
    }
    for (const evidence of result.evidence.filter((item) => item.stage === 'ocr_poi' || item.stage === 'facility_id')) {
      evidenceLog.log(evidence.detail, evidence.lat === null ? 'error' : 'success')
    }
    evidenceLog.log(`Approved tool complete: ${result.confirm?.matches_added ?? 0} network matches`, 'success')
    commandTerminal.write(`\x1b[32m${result.confirm?.matches_added ?? 0} network matches added\x1b[0m`)
  } catch (error) {
    evidenceLog.log(error.message, 'error')
    commandTerminal.write(`\x1b[31m${error.message}\x1b[0m`)
  }
}

function renderCandidateBoard(analysis) {
  const candidates = analysis?.candidates ?? []
  candidateList.replaceChildren()
  if (!candidates.length) {
    const emptyState = document.createElement('p')
    emptyState.className = 'candidate-empty-state'
    emptyState.textContent = 'No candidates found'
    candidateList.append(emptyState)
    return
  }

  candidates.slice(0, 10).forEach((candidate, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'candidate-row'
    const title = document.createElement('strong')
    title.textContent = `${String(index + 1).padStart(2, '0')}  ${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)}`
    const sources = [...new Set(candidate.evidences.map((item) => item.stage.toUpperCase()))]
    const detail = document.createElement('span')
    detail.textContent = `${sources.join(' + ') || 'Evidence'} · score ${candidate.score.toFixed(3)}`
    button.append(title, detail)
    button.addEventListener('click', () => {
      const evidence = candidate.evidences[0]
      atlasMap.setCandidate(candidate.lat, candidate.lon, {
        radius: evidence?.radius_m ?? 10_000,
        confidence: analysis.result.confidence,
        source: 'candidate board',
      })
      atlasMap.focusCandidate(candidate.lat, candidate.lon, evidence?.radius_m ?? 10_000)
      currentAnalysis.result = {
        ...currentAnalysis.result,
        lat: candidate.lat,
        lon: candidate.lon,
        radius_m: evidence?.radius_m ?? currentAnalysis.result.radius_m,
      }
    })
    candidateList.append(button)
  })
}

function exportAnalysis() {
  if (!currentAnalysis) return
  const blob = new Blob([JSON.stringify(currentAnalysis, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'atlas-analysis.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

exportButton.addEventListener('click', exportAnalysis)
renderToolCards(null)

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

  let uploadedPhoto
  try {
    uploadedPhoto = await uploadPhoto(file)
  } catch (error) {
    evidenceLog.log(error.message, 'error')
    photoPreview.hidden = true
    dropZoneLabel.hidden = false
    fitLeftPanelToPhoto()
    return
  }

  evidenceLog.log(`Photo uploaded: ${uploadedPhoto.savedName}`, 'success')
  photoUploaded = true
  uploadedSavedName = uploadedPhoto.savedName
  dropZone.classList.add('locked')
  imagePanel.classList.add('uploaded')

  try {
    evidenceLog.log('Running local EXIF analysis...', 'info')
    renderToolCards({ stages: { exif: 'running', geoclip: 'running' } })
    const analysis = await analyzePhoto(uploadedPhoto.savedName)
    currentAnalysis = analysis
    exportButton.disabled = false
    renderToolCards(analysis)
    renderCandidateBoard(analysis)
    atlasMap.setResult(analysis.result, analysis.evidence)

    const { latitude, longitude, gps_direction_degrees: direction } = analysis.metadata

    if (latitude !== null && longitude !== null) {
      const gpsEvidence = analysis.evidence.find((item) => item.stage === 'exif')
      atlasMap.setCandidate(latitude, longitude, {
        radius: gpsEvidence?.radius_m,
        confidence: 'medium',
        source: 'EXIF GPS (unverified)',
      })
      evidenceLog.log(
        `EXIF GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)} ±${gpsEvidence?.radius_m ?? 30} m (unverified)`,
        'success',
      )
      if (direction !== null) atlasMap.setCameraDirection(latitude, longitude, direction)
    } else {
      evidenceLog.log('EXIF analysis complete: no GPS coordinates found', 'info')
    }

    for (const candidate of analysis.candidates.slice(0, 10)) {
      const candidateStages = [...new Set(candidate.evidences.map((item) => item.stage))]
      evidenceLog.log(
        `Candidate ${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} · ${candidateStages.join('+')} · score ${candidate.score.toFixed(3)}`,
        'info',
      )
    }
    for (const contradiction of analysis.result.contradictions) {
      evidenceLog.log(contradiction, 'error')
    }
    if (analysis.stage_errors.geoclip) {
      evidenceLog.log(`GeoCLIP unavailable: ${analysis.stage_errors.geoclip}`, 'error')
    }

    for (const [label, value] of [
      ['Capture time', analysis.metadata.datetime_original],
      ['Camera', [analysis.metadata.camera_make, analysis.metadata.camera_model].filter(Boolean).join(' ')],
      ['35 mm focal length', analysis.metadata.focal_length_35mm ? `${analysis.metadata.focal_length_35mm} mm` : null],
    ]) {
      if (value) evidenceLog.log(`${label}: ${value}`, 'info')
    }
  } catch (error) {
    evidenceLog.log(`Analysis failed: ${error.message}`, 'error')
    renderToolCards({ stages: { exif: 'completed', geoclip: 'failed' }, stage_errors: { geoclip: error.message } })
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
  if (!photoPreview.src || photoPreview.hidden) return
  photoModalImage.src = photoPreview.currentSrc || photoPreview.src
  photoModal.hidden = false
}

function closePhotoModal() {
  photoModal.hidden = true
  photoModalImage.removeAttribute('src')
  if (!photoPreview.hidden) photoPreview.focus({ preventScroll: true })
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
