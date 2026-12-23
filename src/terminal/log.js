import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'

export function createLogTerminal(element) {
  const terminal = new Terminal({
    cursorBlink: false,
    cursorStyle: 'block',
    convertEol: true,
    disableStdin: true,
    fontFamily: 'Consolas, "Courier New", monospace',
    fontSize: 13,
    lineHeight: 1.25,
    scrollback: 2000,
    theme: {
      background: '#0a0c0e',
      foreground: '#d2d6dc',
      cursor: '#d2d6dc',
      yellow: '#e6b800',
      selectionBackground: '#343942',
      scrollbarSliderBackground: '#34383f',
      scrollbarSliderHoverBackground: '#4b515a',
      scrollbarSliderActiveBackground: '#5c636e',
    },
  })

  const fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)
  terminal.open(element)
  fitAddon.fit()

  terminal.writeln('\x1b[90mEvidence log\x1b[0m')
  terminal.writeln('\x1b[33m~$ATLAS>\x1b[0m \x1b[90mWaiting for evidence...\x1b[0m')

  let fitFrame = 0
  const observer = new ResizeObserver(() => {
    window.cancelAnimationFrame(fitFrame)
    fitFrame = window.requestAnimationFrame(() => fitAddon.fit())
  })
  observer.observe(element)

  return {
    terminal,
    log(message, type = 'info') {
      const prefix = type === 'error' ? '\x1b[31m[ERROR]\x1b[0m'
        : type === 'success' ? '\x1b[32m[OK]\x1b[0m'
          : '\x1b[36m[INFO]\x1b[0m'
      terminal.writeln(`\x1b[33m~$ATLAS>\x1b[0m ${prefix} ${message}`)
      terminal.scrollToBottom()
    },
  }
}