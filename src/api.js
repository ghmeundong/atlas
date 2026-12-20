export async function getHealth() {
  const response = await fetch('http://127.0.0.1:8000/health')
  if (!response.ok) throw new Error(`코어 상태 확인 실패: ${response.status}`)
  return response.json()
}
