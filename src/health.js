import { getHealth } from './api.js'

export function initializeHealthStatus(evidenceLog) {
  getHealth()
    .then((status) => {
      document.querySelector('.top-bar').dataset.core = status.status
      evidenceLog.log(`Python core status: ${status.status}`, 'success', 'SYSTEM')
    })
    .catch(() => {
      document.querySelector('.top-bar').dataset.core = 'offline'
      evidenceLog.log('Python core is offline', 'error', 'SYSTEM')
    })
}