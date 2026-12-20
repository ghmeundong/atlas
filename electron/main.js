import { app, BrowserWindow } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const projectDir = path.resolve(currentDir, '..')
let pythonProcess = null

function startPythonCore() {
  pythonProcess = spawn('python', ['-m', 'uvicorn', 'atlas.server:app', '--host', '127.0.0.1', '--port', '8000'], {
    cwd: projectDir,
  })

  pythonProcess.stdout?.on('data', (data) => console.log(`[atlas] ${data}`))
  pythonProcess.stderr?.on('data', (data) => console.error(`[atlas] ${data}`))
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (!app.isPackaged) {
    window.loadURL('http://127.0.0.1:5173')
  } else {
    window.loadFile(path.join(projectDir, 'dist', 'index.html'))
  }
}

app.whenReady().then(() => {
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
