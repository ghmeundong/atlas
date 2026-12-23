import { state } from '../state.js'

const stageLabels = {
  completed: 'Completed',
  running: 'Running',
  available: 'Available',
  unavailable: 'Unavailable',
  failed: 'Failed',
  no_candidates: 'No candidates',
}

export function createToolList(toolList, onReview) {
  return function renderToolCards(analysis) {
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
      const statusLabel = document.createElement('span')
      statusLabel.textContent = stageLabels[status] ?? status
      heading.append(name, statusLabel)

      const description = document.createElement('p')
      description.textContent = tool.summary
      const detail = document.createElement('p')
      detail.className = 'tool-card-detail'
      detail.textContent = errors[tool.id] ?? `${tool.network ? 'Network tool' : 'Local tool'} · ${tool.category}`
      article.append(heading, description, detail)

      if (tool.network && state.uploadedSavedName && !['completed', 'running'].includes(status)) {
        const runButton = document.createElement('button')
        runButton.type = 'button'
        runButton.className = 'tool-run-button'
        runButton.textContent = 'Review and run'
        runButton.addEventListener('click', () => onReview(tool, article))
        article.append(runButton)
      }

      return article
    }))
  }
}