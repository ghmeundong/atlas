import { state } from '../state.js'

export function createCandidateBoard(candidateList, atlasMap) {
  return function renderCandidateBoard(analysis) {
    const candidates = analysis?.candidates ?? []
    candidateList.replaceChildren()
    if (!candidates.length) {
      const emptyState = document.createElement('p')
      emptyState.className = 'candidate-empty-state'
      emptyState.textContent = 'No candidates found'
      candidateList.append(emptyState)
      return
    }

    const topCandidate = candidates[0]
    if (topCandidate) {
      const topEvidence = topCandidate.evidences[0]
      const topRadius = topEvidence?.radius_m ?? 10_000
      atlasMap.setCandidate(topCandidate.lat, topCandidate.lon, {
        radius: topRadius,
        confidence: analysis?.result?.confidence,
        source: 'candidate board rank 1',
      })
      atlasMap.focusCandidate(topCandidate.lat, topCandidate.lon, topRadius)

      if (state.currentAnalysis?.result) {
        state.currentAnalysis.result.lat = topCandidate.lat
        state.currentAnalysis.result.lon = topCandidate.lon
        state.currentAnalysis.result.radius_m = topRadius
      }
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
        state.currentAnalysis.result = {
          ...state.currentAnalysis.result,
          lat: candidate.lat,
          lon: candidate.lon,
          radius_m: evidence?.radius_m ?? state.currentAnalysis.result.radius_m,
        }
      })
      candidateList.append(button)
    })
  }
}