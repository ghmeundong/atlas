export async function getHealth() {
  const response = await fetch('http://127.0.0.1:8000/health')
  if (!response.ok) throw new Error(`Failed to check core status: ${response.status}`)
  return response.json()
}

export async function uploadPhoto(file) {
  const formData = new FormData()
  formData.append('photo', file)

  const response = await fetch('http://127.0.0.1:8000/upload', {
    method: 'POST',
    body: formData,
  })

  const result = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(result?.detail || `Upload failed: ${response.status}`)
  }

  return result
}

export async function analyzePhoto(savedName) {
  const query = new URLSearchParams({ saved_name: savedName })
  const response = await fetch(`http://127.0.0.1:8000/analyze?${query}`, {
    method: 'POST',
  })

  const result = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(result?.detail || `Analysis failed: ${response.status}`)
  }

  return result
}
