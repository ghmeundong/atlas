import { initializeAtlasMap } from '../map.js'
import { createCommandTerminal } from '../terminal/command.js'
import { createLogTerminal } from '../terminal/log.js'
import { renderShell } from '../ui/shell.js'
import { state } from '../state.js'
import { exportAnalysis } from '../export.js'
import { initializeHealthStatus } from '../health.js'
import { initializePhotoModal } from '../photos/modal.js'
import { createToolList } from '../tools/list.js'
import { createCandidateBoard } from '../candidates/board.js'
import { initializeTerminalPanel } from '../terminal/panel.js'
import { createTerminalCommandHandler } from '../tools/command-handler.js'
import { createConfirmReviewHandler } from '../tools/confirmation.js'
import { initializePhotoInput } from '../photos/input.js'

export function initializeApp() {
  renderShell(document.querySelector('#app'))

  const summary = document.querySelector('#candidate-summary')
  const toolList = document.querySelector('#tool-list')
  const candidateList = document.querySelector('#candidate-list')
  const exportButton = document.querySelector('#export-result')
  const evidenceLog = createLogTerminal(document.querySelector('#evidence-list'))

  let commandTerminal
  let setTerminalHeight
  const openConfirmReview = createConfirmReviewHandler({
    evidenceLog,
    commandTerminal: {
      write: (message) => commandTerminal.write(message),
      setCommand: (command) => commandTerminal.setCommand(command),
    },
    setTerminalHeight: (height) => setTerminalHeight(height),
  })
  const renderToolCards = createToolList(toolList, openConfirmReview)

  const atlasMap = initializeAtlasMap(document.querySelector('#map'), (candidate) => {
    if (candidate.lat === null || candidate.lon === null) {
      summary.textContent = 'ATLAS: Location unknown'
      return
    }

    const candidateText = `ATLAS: ${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} · ${candidate.radius < 1000 ? `${Math.round(candidate.radius)} m` : `${(candidate.radius / 1000).toFixed(1)} km`} radius · ${candidate.confidence}`
    summary.textContent = candidateText
    if (candidate.source === 'manual') {
      evidenceLog.log(`${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} - manual candidate selected`, 'success', 'CANDIDATE')
    }
  })

  const centerPanel = document.querySelector('.center-panel')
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

  const renderCandidateBoard = createCandidateBoard(candidateList, atlasMap)

  exportButton.addEventListener('click', () => exportAnalysis(state.currentAnalysis))
  renderToolCards(null)

  setTerminalHeight = initializeTerminalPanel(
    centerPanel,
    resizer,
    collapseButton,
    maximizeButton,
  )

  const handleTerminalCommand = createTerminalCommandHandler({
    evidenceLog,
    commandTerminal: { write: (message) => commandTerminal.write(message) },
    setTerminalHeight,
    onAnalysis(result) {
      exportButton.disabled = false
      renderToolCards(result)
      renderCandidateBoard(result)
      atlasMap.setResult(result.result, result.evidence)
    },
  })
  commandTerminal = createCommandTerminal(document.querySelector('#tool-input'), handleTerminalCommand)

  initializePhotoInput({
    dropZone,
    dropZoneLabel,
    photoInput,
    photoPreview,
    leftPanel,
    imagePanel,
    evidenceLog,
    renderToolCards,
    renderCandidateBoard,
    atlasMap,
    exportButton,
  })

  initializeHealthStatus(evidenceLog)
  initializePhotoModal(photoPreview, photoModal, photoModalImage)
}
