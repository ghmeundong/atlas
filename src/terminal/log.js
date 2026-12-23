export function createLogTerminal(element) {
  element.replaceChildren()
  element.classList.add('evidence-log-list')

  function scrollToBottom() {
    element.scrollTop = element.scrollHeight
  }

  function appendTextRow(message, type, category) {
    const status = type === 'error' ? 'ERROR'
      : type === 'success' ? 'OK'
        : type === 'running' ? 'RUN'
          : 'INFO'
    const statusClass = type === 'error' ? 'error'
      : type === 'success' ? 'success'
        : type === 'running' ? 'running'
          : 'info'
    const task = String(category).toUpperCase().replace(/[^A-Z0-9_-]/g, '-')

    const row = document.createElement('div')
    row.className = 'evidence-log-row'

    const statusElement = document.createElement('span')
    statusElement.className = `evidence-log-status ${statusClass}`
    statusElement.textContent = `[${status}]`

    const taskElement = document.createElement('span')
    taskElement.className = 'evidence-log-task'
    taskElement.textContent = `[${task}]`

    const messageElement = document.createElement('span')
    messageElement.className = 'evidence-log-message'
    messageElement.textContent = ` ${message}`

    row.append(statusElement, taskElement, messageElement)
    element.append(row)
    scrollToBottom()
  }

  function appendHighlightedJson(element, value) {
    const json = Array.isArray(value)
      ? `${value.map((item) => JSON.stringify(item, null, 2)
          .split('\n')
          .map((line) => `  ${line}`)
          .join('\n')).join(',\n')}\n}`
      : JSON.stringify(value, null, 2)
    const tokenPattern = /("(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|-?\b(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b|[{}\[\],])/g
    let cursor = 0

    for (const match of json.matchAll(tokenPattern)) {
      if (match.index > cursor) {
        element.append(document.createTextNode(json.slice(cursor, match.index)))
      }

      const token = match[0]
      const span = document.createElement('span')
      if (token.startsWith('"') && token.trimEnd().endsWith(':')) span.className = 'json-key'
      else if (token.startsWith('"')) span.className = 'json-string'
      else if (/^-/.test(token) || /^\d/.test(token)) span.className = 'json-number'
      else if (/^(true|false)$/.test(token)) span.className = 'json-boolean'
      else if (token === 'null') span.className = 'json-null'
      else span.className = 'json-punctuation'

      span.textContent = token
      element.append(span)
      cursor = match.index + token.length
    }

    if (cursor < json.length) {
      element.append(document.createTextNode(json.slice(cursor)))
    }
  }

  return {
    terminal: null,
    log(message, type = 'info', category = 'SYSTEM', payload = null) {
      if (payload === null) {
        appendTextRow(message, type, category)
        return
      }

      const status = type === 'error' ? 'ERROR'
        : type === 'success' ? 'OK'
          : type === 'running' ? 'RUN'
            : 'INFO'
      const statusClass = type === 'error' ? 'error'
        : type === 'success' ? 'success'
          : type === 'running' ? 'running'
            : 'info'
      const task = String(category).toUpperCase().replace(/[^A-Z0-9_-]/g, '-')

      const details = document.createElement('details')
      details.className = 'evidence-log-details'

      const summary = document.createElement('summary')
      summary.className = 'evidence-log-row evidence-log-summary'

      const statusElement = document.createElement('span')
      statusElement.className = `evidence-log-status ${statusClass}`
      statusElement.textContent = `[${status}]`

      const taskElement = document.createElement('span')
      taskElement.className = 'evidence-log-task'
      taskElement.textContent = `[${task}]`

      const messageElement = document.createElement('span')
      messageElement.className = 'evidence-log-message'
      messageElement.textContent = ` ${message}  { ... }`

      const setCollapsedLabel = () => {
        messageElement.textContent = details.open
          ? ` ${message} {`
          : ` ${message}  { ... }`
      }
      details.addEventListener('toggle', setCollapsedLabel)
      setCollapsedLabel()

      summary.append(statusElement, taskElement, messageElement)

      const payloadElement = document.createElement('pre')
      payloadElement.className = 'evidence-log-payload'
      appendHighlightedJson(payloadElement, payload)

      details.append(summary, payloadElement)
      element.append(details)
      scrollToBottom()
    },
  }
}