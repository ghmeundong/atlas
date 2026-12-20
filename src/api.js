export async function getHealth() {
  const response = await fetch('http://127.0.0.1:8000/health')
  if (!response.ok) throw new Error(`Failed to check core status: ${response.status}`)
  return response.json()
}
