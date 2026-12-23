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

export async function openReverseImageProvider(provider, outboundImage, privacyApproved) {
  const response = await fetch('http://127.0.0.1:8000/tools/reverse-image/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, outbound_image: outboundImage, privacy_approved: privacyApproved }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok) throw new Error(result?.detail || `Could not open provider: ${response.status}`)
  return result
}

export async function runConfirmTool(savedName, toolId, options = {}) {
  const response = await fetch(`http://127.0.0.1:8000/tools/${encodeURIComponent(toolId)}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      saved_name: savedName,
      text: options.text ?? '',
      lat: options.lat ?? null,
      lon: options.lon ?? null,
      radius_m: options.radius_m ?? 5000,
      privacy_approved: options.privacyApproved ?? false,
      provider: options.provider ?? '',
      result_urls: options.resultUrls ?? [],
      result_text: options.resultText ?? '',
      result_lat: options.resultLat ?? null,
      result_lon: options.resultLon ?? null,
      outbound_image: options.outboundImage ?? 'original',
    }),
  })

  const result = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(result?.detail || `Tool execution failed: ${response.status}`)
  }
  return result
}
