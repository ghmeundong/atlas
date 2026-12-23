import { state } from '../state.js'

export function createConfirmReviewHandler({ evidenceLog, commandTerminal, setTerminalHeight }) {
  return function openConfirmReview(tool) {
    evidenceLog.log(`Preparing review for ${tool.name}...`, 'running', 'COMMAND')

    if (!state.uploadedSavedName || !state.currentAnalysis) {
      evidenceLog.log('Upload and analyze a photo before running a network tool.', 'error', 'NETWORK')
      return
    }

    const analysis = state.currentAnalysis
    const clueStage = analysis.clue_extract
    if (clueStage?.ran) {
      evidenceLog.log(
        clueStage.tool_version?.startsWith('ollama:')
          ? `VLM analysis ready: ${clueStage.tool_version}`
          : 'VLM is disabled or unavailable; using heuristic clue extraction',
        clueStage.tool_version?.startsWith('ollama:') ? 'success' : 'info',
        'VLM',
      )
    } else if (clueStage?.gate_reason) {
      evidenceLog.log(`VLM was not run: ${clueStage.gate_reason}`, 'info', 'VLM')
    }

    if (analysis.stage_errors?.clue_extract) {
      evidenceLog.log(`VLM stage failed: ${analysis.stage_errors.clue_extract}`, 'error', 'VLM')
    }

    if (tool.id === 'reverse_image') {
      const command = 'atlas tool reverse_image --provider "Google Lens" --outbound original --open-provider --privacy-approved'
      setTerminalHeight(Math.max(state.terminalHeight, 220))
      evidenceLog.log('Prepared terminal command: open Google Lens manually. Replace provider/outbound and remove --open-provider after uploading and searching.', 'info', 'COMMAND')
      evidenceLog.log('Reverse-image privacy: original photo or crop may be sent to the provider only after approval.', 'info', 'NETWORK')
      commandTerminal.write('\x1b[90mReview provider and outbound image, then press Enter. Use --result-url/--result-text to register pasted results.\x1b[0m')
      commandTerminal.setCommand(command)
      evidenceLog.log('Provider alternatives: Google Lens or Yandex Images.', 'info', 'NETWORK')
      return
    }

    const ocrText = state.currentAnalysis.ocr?.text || ''
    const text = tool.id === 'facility_id_lookup'
      ? ocrText
      : state.currentAnalysis.ocr?.sign_names?.join(' ') || ocrText
    const lat = state.currentAnalysis.result?.lat
    const lon = state.currentAnalysis.result?.lon
    const encodedText = JSON.stringify(text)
    const locationArgs = lat !== null && lat !== undefined && lon !== null && lon !== undefined
      ? ` --lat ${lat} --lon ${lon}`
      : ''

    if (!text.trim()) {
      evidenceLog.log('Search text could not be generated from OCR. Review and add --text manually.', 'error', 'OCR')
    } else {
      evidenceLog.log(`Search text prepared: ${text.slice(0, 500)}`, 'success', 'OCR')
    }

    if (!locationArgs) {
      evidenceLog.log('No candidate coordinates are available. The tool cannot determine a search center yet.', 'error', 'CANDIDATE')
    } else {
      evidenceLog.log(`Search center prepared: ${lat}, ${lon}`, 'success', 'CANDIDATE')
    }

    const command = `atlas tool ${tool.id}${text ? ` --text ${encodedText}` : ''} --privacy-approved${locationArgs}`

    setTerminalHeight(Math.max(state.terminalHeight, 220))
    evidenceLog.log(`Prepared terminal command: ${command}`, 'info', 'COMMAND')
    commandTerminal.write('\x1b[90mReview OCR text, then press Enter to execute.\x1b[0m')
    commandTerminal.setCommand(command)
  }
}