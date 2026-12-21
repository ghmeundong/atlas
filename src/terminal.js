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
  let cursor = 0

  const promptText = '~$ATLAS> '

  function renderCommand() {
    terminal.write('\r\x1b[K')
    terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')
    terminal.write('\x1b[37m' + command)
    const remaining = command.length - cursor
    if (remaining > 0) terminal.write(`\x1b[${remaining}D`)
  }

  terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')

  terminal.onData((data) => {
    if (data === '\r') {
      terminal.writeln('')
      const entered = command.trim()
      if (entered) onCommand(entered)
      command = ''
      cursor = 0
      terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')
      return
    }

    if (data === '\x1b[D') {
      if (cursor > 0) {
        cursor -= 1
        terminal.write('\x1b[D')
      }
      return
    }

    if (data === '\x1b[C') {
      if (cursor < command.length) {
        cursor += 1
        terminal.write('\x1b[C')
      }
      return
    }

    if (data === '\x1b[H' || data === '\x01') {
      cursor = 0
      renderCommand()
      return
    }

    if (data === '\x1b[F' || data === '\x05') {
      cursor = command.length
      renderCommand()
      return
    }

    if (data === '\x7f' || data === '\b') {
      if (cursor > 0) {
        command = command.slice(0, cursor - 1) + command.slice(cursor)
        cursor -= 1
        renderCommand()
      }
      return
    }

    if (data === '\x1b[3~') {
      if (cursor < command.length) {
        command = command.slice(0, cursor) + command.slice(cursor + 1)
        renderCommand()
      }
      return
    }

    if (data.startsWith('\x1b')) return

    if (data.length > 0) {
      command = command.slice(0, cursor) + data + command.slice(cursor)
      cursor += data.length
      renderCommand()
    }
  })

  element.addEventListener('mousedown', (event) => {
    event.preventDefault()
    const screen = element.querySelector('.xterm-screen')
    if (!screen) return

    const bounds = screen.getBoundingClientRect()
    const columnWidth = bounds.width / terminal.cols
    const column = Math.floor((event.clientX - bounds.left) / columnWidth)
    cursor = Math.max(0, Math.min(command.length, column - promptText.length))
    renderCommand()
    terminal.focus()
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
    setCommand(text) {
      const safeText = String(text).replace(/[\r\n]/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ')
      command = safeText
      cursor = safeText.length
      renderCommand()
      terminal.scrollToBottom()
      terminal.focus()
    },
  }
}
