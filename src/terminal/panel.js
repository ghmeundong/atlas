import { state } from '../state.js'

export function initializeTerminalPanel(centerPanel, resizer, collapseButton, maximizeButton) {
  function setTerminalHeight(height) {
    state.terminalHeight = Math.max(72, Math.min(window.innerHeight - 140, height))
    centerPanel.style.setProperty('--terminal-height', `${state.terminalHeight}px`)
  }

  collapseButton.addEventListener('click', () => {
    if (state.terminalHeight > 72) {
      state.previousHeight = state.terminalHeight
      setTerminalHeight(72)
    } else {
      setTerminalHeight(state.previousHeight)
    }
  })

  maximizeButton.addEventListener('click', () => {
    const targetHeight = state.terminalHeight > window.innerHeight * 0.6
      ? state.previousHeight
      : window.innerHeight - 140

    if (state.terminalHeight <= window.innerHeight * 0.6) {
      state.previousHeight = state.terminalHeight
    }

    setTerminalHeight(targetHeight)
  })

  resizer.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    resizer.setPointerCapture(event.pointerId)

    const startY = event.clientY
    const startHeight = state.terminalHeight

    const move = (moveEvent) => {
      setTerminalHeight(startHeight + (startY - moveEvent.clientY))
    }

    const stop = () => {
      resizer.removeEventListener('pointermove', move)
      resizer.removeEventListener('pointerup', stop)
    }

    resizer.addEventListener('pointermove', move)
    resizer.addEventListener('pointerup', stop)
  })

  return setTerminalHeight
}