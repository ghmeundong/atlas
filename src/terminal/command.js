import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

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
  let preparedCommandText = null
  let executing = false

  const promptText = '~$ATLAS> '

  function renderCommand() {
    terminal.write('\x1b[?7l')
    terminal.write('\r\x1b[2K\x1b[0J')
    terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')

    const available = Math.max(1, terminal.cols - promptText.length - 1)
    const visibleStart = cursor > available
      ? Math.max(0, cursor - available)
      : 0
    const visible = command.slice(visibleStart, visibleStart + available)
    terminal.write('\x1b[37m' + visible)

    const visibleCursor = cursor - visibleStart
    const remaining = visible.length - visibleCursor
    if (remaining > 0) terminal.write(`\x1b[${remaining}D`)
    terminal.write('\x1b[?7h')
  }

  terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')

  terminal.onData((data) => {
    if (data === '\r' || data === '\n') {
      if (executing) return
      executing = true
      terminal.writeln('')
      const entered = command.trim()
      if (entered) onCommand(entered)
      command = ''
      cursor = 0
      preparedCommandText = null
      terminal.write('\x1b[33m~$ATLAS>\x1b[0m ')
      window.setTimeout(() => {
        executing = false
      }, 300)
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

  let commandFitFrame = 0
  const observer = new ResizeObserver(() => {
    window.cancelAnimationFrame(commandFitFrame)
    commandFitFrame = window.requestAnimationFrame(() => fitAddon.fit())
  })
  observer.observe(element)

  return {
    terminal,
    write(message) {
      terminal.writeln(message)
      terminal.scrollToBottom()
    },
    setCommand(text) {
      const safeText = String(text).replace(/[\r\n]/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ')
      if (preparedCommandText === safeText) {
        terminal.focus()
        return
      }
      preparedCommandText = safeText
      executing = false
      command = safeText
      cursor = safeText.length
      renderCommand()
      terminal.scrollToBottom()
      terminal.focus()
    },
  }
}