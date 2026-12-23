export function exportAnalysis(analysis) {
  if (!analysis) return
  const blob = new Blob([JSON.stringify(analysis, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'atlas-analysis.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}