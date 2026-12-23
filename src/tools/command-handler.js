import { openReverseImageProvider, runConfirmTool } from '../api.js'
import { state } from '../state.js'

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

export function createTerminalCommandHandler({ evidenceLog, commandTerminal, setTerminalHeight, onAnalysis }) {
  async function executeConfirmTool(tool, text = '', lat = null, lon = null, options = {}) {
    if (!state.uploadedSavedName || !state.currentAnalysis) return

    evidenceLog.log(`Running approved tool: ${tool.name}`, 'running', 'NETWORK')
    try {
      const result = await runConfirmTool(state.uploadedSavedName, tool.id, {
        text,
        lat: lat ?? state.currentAnalysis.result?.lat,
        lon: lon ?? state.currentAnalysis.result?.lon,
        privacyApproved: true,
        provider: options.provider,
        resultText: options.resultText,
        resultUrls: options.resultUrls,
        resultLat: options.resultLat,
        resultLon: options.resultLon,
        outboundImage: options.outboundImage,
      })
      state.currentAnalysis = result
      onAnalysis(result)

      for (const query of result.confirm?.queries ?? []) {
        evidenceLog.log(`POI query: ${query}`, 'info', 'OCR')
      }
      for (const evidence of result.evidence.filter((item) => item.stage === 'ocr_poi' || item.stage === 'facility_id')) {
        evidenceLog.log(evidence.detail, evidence.lat === null ? 'error' : 'success', 'NETWORK')
      }
      evidenceLog.log(`Approved tool complete: ${result.confirm?.matches_added ?? 0} network matches`, 'success', 'NETWORK')
      commandTerminal.write(`\x1b[32m${result.confirm?.matches_added ?? 0} network matches added\x1b[0m`)
    } catch (error) {
      evidenceLog.log(error.message, 'error', 'NETWORK')
      commandTerminal.write(`\x1b[31m${error.message}\x1b[0m`)
    }
  }

  return async function handleTerminalCommand(command) {
    evidenceLog.log(`COMMAND: ${command}`, 'info', 'COMMAND')
    const tokens = tokenizeCommand(command)
    if (tokens[0] !== 'atlas' || tokens[1] !== 'tool') {
      evidenceLog.log('Command rejected: expected atlas tool <tool_id>', 'error', 'COMMAND')
      commandTerminal.write('\x1b[90mUsage: atlas tool ocr_poi --text "text" --privacy-approved [--lat lat --lon lon]\x1b[0m')
      return
    }

    const toolId = tokens[2]
    if (!['ocr_poi', 'facility_id_lookup', 'reverse_image'].includes(toolId)) {
      evidenceLog.log(`Command rejected: unknown tool ${toolId || '(missing)'}`, 'error', 'COMMAND')
      commandTerminal.write(`\x1b[31mUnknown tool: ${toolId || '(missing)'}\x1b[0m`)
      return
    }

    let text = ''
    let privacyApproved = false
    let lat = state.currentAnalysis?.result?.lat ?? null
    let lon = state.currentAnalysis?.result?.lon ?? null
    for (let index = 3; index < tokens.length; index += 1) {
      if (tokens[index] === '--text') text = tokens[index + 1] ?? ''
      if (tokens[index] === '--privacy-approved') privacyApproved = true
      if (tokens[index] === '--lat') lat = Number(tokens[index + 1])
      if (tokens[index] === '--lon') lon = Number(tokens[index + 1])
    }

    if (!state.uploadedSavedName || !state.currentAnalysis) {
      evidenceLog.log('Execution blocked: upload and analyze a photo first.', 'error', 'PHOTO')
      commandTerminal.write('\x1b[31mUpload and analyze a photo first.\x1b[0m')
      return
    }
    if (toolId !== 'reverse_image' && !text.trim()) {
      evidenceLog.log('Execution blocked: search text is missing.', 'error', 'OCR')
      commandTerminal.write('\x1b[31mSearch text is missing. Review OCR text and add --text.\x1b[0m')
      return
    }
    if (!privacyApproved) {
      evidenceLog.log('Execution blocked: privacy approval is missing.', 'error', 'NETWORK')
      commandTerminal.write('\x1b[31mPrivacy review is required. Add --privacy-approved.\x1b[0m')
      return
    }

    let provider = ''
    let resultText = ''
    let resultUrl = ''
    let outboundImage = 'original'
    let openProvider = false
    let resultLat = null
    let resultLon = null
    for (let index = 3; index < tokens.length; index += 1) {
      if (tokens[index] === '--provider') provider = tokens[index + 1] ?? ''
      if (tokens[index] === '--result-text') resultText = tokens[index + 1] ?? ''
      if (tokens[index] === '--result-url') resultUrl = tokens[index + 1] ?? ''
      if (tokens[index] === '--outbound') outboundImage = tokens[index + 1] ?? 'original'
      if (tokens[index] === '--open-provider') openProvider = true
      if (tokens[index] === '--result-lat') resultLat = Number(tokens[index + 1])
      if (tokens[index] === '--result-lon') resultLon = Number(tokens[index + 1])
    }

    const tool = {
      id: toolId,
      name: toolId === 'ocr_poi' ? 'OCR + POI Search'
        : toolId === 'facility_id_lookup' ? 'Facility ID Pattern Match'
        : 'Manual Reverse-Image Search',
    }
    if (toolId === 'reverse_image') {
      if (openProvider) {
        evidenceLog.log(`Opening approved reverse-image provider: ${provider || 'Google Lens'}`, 'running', 'NETWORK')
        try {
          await openReverseImageProvider(provider || 'Google Lens', outboundImage, true)
          evidenceLog.log(`Opened ${provider || 'Google Lens'} for manual search. No photo was uploaded automatically.`, 'success', 'NETWORK')
          commandTerminal.write(`\x1b[32mOpened ${provider || 'Google Lens'} for manual search\x1b[0m`)
        } catch (error) {
          evidenceLog.log(`Provider could not be opened: ${error.message}`, 'error', 'NETWORK')
          commandTerminal.write(`\x1b[31m${error.message}\x1b[0m`)
        }
        return
      }

      if (!resultUrl && !resultText) {
        evidenceLog.log('Registration blocked: paste --result-url or --result-text.', 'error', 'REVERSE_IMAGE')
        commandTerminal.write('\x1b[31mPaste --result-url or --result-text before registering the reverse-image result.\x1b[0m')
        return
      }
      await executeConfirmTool(tool, text, lat, lon, {
        provider,
        resultText,
        resultUrls: resultUrl ? [resultUrl] : [],
        resultLat,
        resultLon,
        outboundImage,
      })
    } else {
      await executeConfirmTool(tool, text, lat, lon)
    }
  }
}