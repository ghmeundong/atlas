import { app, BrowserWindow, Menu } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const projectDir = path.resolve(currentDir, '..')
let pythonProcess = null

Menu.setApplicationMenu(null)

function startPythonCore() {
  if (process.env.ATLAS_CORE_EXTERNAL === '1') return

  const windowsPython = path.join(projectDir, '.venv', 'Scripts', 'python.exe')
  const pythonExecutable = process.platform === 'win32' && existsSync(windowsPython)
    ? windowsPython
    : 'python'

  pythonProcess = spawn(pythonExecutable, ['-m', 'uvicorn', 'atlas.server:app', '--host', '127.0.0.1', '--port', '8000'], {
    cwd: projectDir,
  })

  pythonProcess.stdout?.on('data', (data) => console.log(`[atlas] ${data}`))
  pythonProcess.stderr?.on('data', (data) => console.error(`[atlas] ${data}`))
}

function configureWindow(window) {
  window.setMenu(null)
  window.setMenuBarVisibility(false)
  window.autoHideMenuBar = true

  window.webContents.setVisualZoomLevelLimits(1, 1)
  window.webContents.setZoomFactor(1)

  window.webContents.on('before-input-event', (event, input) => {
    const key = input.key.toLowerCase()
    const isModifier = input.control || input.meta
    const blockedKeys = new Set(Array.from({ length: 12 }, (_, index) => `f${index + 1}`))
    const blockedCtrlKeys = new Set(['n', 't', 'w', 'r', 'p', 's', 'f', 'l', 'u', 'd', 'q', 'h', 'j', 'y', 'o', 'b', '=', '-', '+', '0'])

    if (blockedKeys.has(key) || (isModifier && blockedCtrlKeys.has(key)) || input.alt) {
      event.preventDefault()
    }

    if (input.control && input.shift && ['i', 'j', 'c', 'k'].includes(key)) {
      event.preventDefault()
    }
  })

  window.webContents.on('context-menu', (event) => event.preventDefault())
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#090b0d',
      symbolColor: '#b8bdc5',
      height: 52,
    },
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
      spellcheck: false,
    },
  })

  configureWindow(window)

  if (!app.isPackaged) {
    window.loadURL('http://127.0.0.1:5173')
  } else {
    window.loadFile(path.join(projectDir, 'dist', 'index.html'))
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  startPythonCore()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  pythonProcess?.kill()
})
