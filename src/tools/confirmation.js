import { state } from '../state.js'

export function createConfirmReviewHandler({ evidenceLog, commandTerminal, setTerminalHeight }) {
  return function openConfirmReview(tool) {
    if (!state.uploadedSavedName || !state.currentAnalysis) {
      evidenceLog.log('Upload and analyze a photo before running a network tool.', 'error')
      return
    }

    if (tool.id === 'reverse_image') {
      const command = 'atlas tool reverse_image --provider "Google Lens" --outbound original --open-provider --privacy-approved'
      setTerminalHeight(Math.max(state.terminalHeight, 220))
      evidenceLog.log('Prepared terminal command: open Google Lens manually. Replace provider/outbound and remove --open-provider after uploading and searching.', 'info')
      evidenceLog.log('Reverse-image privacy: original photo or crop may be sent to the provider only after approval.', 'info')
      commandTerminal.write('\x1b[90mReview provider and outbound image, then press Enter. Use --result-url/--result-text to register pasted results.\x1b[0m')
      commandTerminal.setCommand(command)
      evidenceLog.log('Provider alternatives: Google Lens or Yandex Images.', 'info')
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
    const command = `atlas tool ${tool.id}${text ? ` --text ${encodedText}` : ''} --privacy-approved${locationArgs}`

    setTerminalHeight(Math.max(state.terminalHeight, 220))
    evidenceLog.log(`Prepared terminal command: ${command}`, 'info')
    commandTerminal.write('\x1b[90mReview OCR text, then press Enter to execute.\x1b[0m')
    commandTerminal.setCommand(command)
  }
}