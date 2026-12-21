import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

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

  const observer = new ResizeObserver(() => fitAddon.fit())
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

export function createCommandTerminal(element, onCommand) {
  const terminal = new Terminal({
    cursorBlink: true,
    cursorStyle: 'block',
    convertEol: true,
    fontFamily: 'Consolas, "Courier New", monospace',
    fontSize: 16,
    lineHeight: 1.35,
    scrollback: 1000,
    theme: {
      background: '#0a0c0e',
      foreground: '#ffffff',
      cursor: '#ffffff',
      yellow: '#e6b800',
      selectionBackground: '#343942',
      scrollbarSliderBackground: '#34383f',
      scrollbarSliderHoverBackground: '#4b515a',
      scrollbarSliderActiveBackground: '#5c636e',
      black: '#090b0d',
      white: '#ffffff',
    },
  })

  const fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)
  terminal.open(element)
  fitAddon.fit()

  let command = ''
  terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')

  terminal.onData((data) => {
    if (data === '\r') {
      terminal.writeln('')
      const entered = command.trim()
      if (entered) onCommand(entered)
      command = ''
      terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')
      return
    }

    if (data === '\u007f') {
      if (command.length > 0) {
        command = command.slice(0, -1)
        terminal.write('\b \b')
      }
      return
    }

    if (data >= ' ' && data <= '~') {
      command += data
      terminal.write('\x1b[37m' + data)
    }
  })

  terminal.focus()

  const observer = new ResizeObserver(() => fitAddon.fit())
  observer.observe(element)

  return {
    terminal,
    write(message) {
      terminal.writeln(message)
      terminal.scrollToBottom()
    },
  }
}
