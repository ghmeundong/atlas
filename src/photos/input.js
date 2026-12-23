import { analyzePhoto, uploadPhoto } from '../api.js'
import { state } from '../state.js'

export function initializePhotoInput({
  dropZone,
  dropZoneLabel,
  photoInput,
  photoPreview,
  leftPanel,
  imagePanel,
  evidenceLog,
  renderToolCards,
  renderCandidateBoard,
  atlasMap,
  exportButton,
}) {
  function fitLeftPanelToPhoto() {
    if (!photoPreview.naturalWidth || !photoPreview.naturalHeight) return

    const leftPanelWidth = leftPanel.clientWidth
    const workspaceHeight = leftPanel.clientHeight
    const photoRatio = photoPreview.naturalWidth / photoPreview.naturalHeight
    const aspectHeight = leftPanelWidth / photoRatio
    const imageHeight = Math.round(Math.max(140, Math.min(workspaceHeight * 0.72, aspectHeight)))

    leftPanel.style.gridTemplateRows = `${imageHeight}px minmax(0, 1fr)`
    evidenceLog.log(`Photo aspect: ${photoPreview.naturalWidth} x ${photoPreview.naturalHeight}`, 'info')
  }

  async function selectPhoto(file) {
    if (!file || state.photoUploaded) {
      if (state.photoUploaded) evidenceLog.log('A photo is already uploaded. Reload to upload another photo.', 'info')
      return
    }

    if (!file.type.startsWith('image/')) {
      evidenceLog.log('Upload rejected: selected file is not an image', 'error')
      return
    }

    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl)
    state.previewUrl = URL.createObjectURL(file)
    photoPreview.src = state.previewUrl
    photoPreview.onload = fitLeftPanelToPhoto
    photoPreview.hidden = false
    dropZoneLabel.hidden = true
    evidenceLog.log(`Uploading: ${file.name}`, 'info')

    let uploadedPhoto
    try {
      uploadedPhoto = await uploadPhoto(file)
    } catch (error) {
      evidenceLog.log(error.message, 'error')
      photoPreview.hidden = true
      dropZoneLabel.hidden = false
      fitLeftPanelToPhoto()
      return
    }

    evidenceLog.log(`Photo uploaded: ${uploadedPhoto.savedName}`, 'success', 'PHOTO')
    state.photoUploaded = true
    state.uploadedSavedName = uploadedPhoto.savedName
    dropZone.classList.add('locked')
    imagePanel.classList.add('uploaded')

    try {
      evidenceLog.log('Starting automatic first-pass analysis...', 'running', 'ANALYSIS')
      evidenceLog.log('Running EXIF metadata extraction...', 'running', 'EXIF')
      evidenceLog.log('Running GeoCLIP candidate generation...', 'running', 'GEOCLIP')
      evidenceLog.log('Running local OCR text extraction...', 'running', 'OCR')
      evidenceLog.log('Evaluating whether the VLM clue gate should run...', 'running', 'VLM')
      renderToolCards({ stages: { exif: 'running', geoclip: 'running', ocr: 'running', clue_extract: 'running' } })
      const analysis = await analyzePhoto(uploadedPhoto.savedName)
      state.currentAnalysis = analysis

      evidenceLog.log(`Automatic stages complete: EXIF=${analysis.stages?.exif ?? 'unknown'}, GeoCLIP=${analysis.stages?.geoclip ?? 'unknown'}, OCR=${analysis.stages?.ocr ?? 'unknown'}, VLM=${analysis.stages?.clue_extract ?? 'unknown'}`, 'success', 'ANALYSIS')

      exportButton.disabled = false
      renderToolCards(analysis)
      renderCandidateBoard(analysis)
      atlasMap.setResult(analysis.result, analysis.evidence)

      const { latitude, longitude, gps_direction_degrees: direction } = analysis.metadata

      if (latitude !== null && longitude !== null) {
        const gpsEvidence = analysis.evidence.find((item) => item.stage === 'exif')
        atlasMap.setCandidate(latitude, longitude, {
          radius: gpsEvidence?.radius_m,
          confidence: 'medium',
          source: 'EXIF GPS (unverified)',
        })
        evidenceLog.log(
          `EXIF GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)} ±${gpsEvidence?.radius_m ?? 30} m (unverified)`,
          'success',
          'EXIF',
        )
        if (direction !== null) atlasMap.setCameraDirection(latitude, longitude, direction)
      } else {
        evidenceLog.log('EXIF analysis complete: no GPS coordinates found', 'info', 'EXIF')
      }

      const candidateJson = analysis.candidates.slice(0, 10).map((candidate, index) => ({
        rank: index + 1,
        lat: candidate.lat,
        lon: candidate.lon,
        score: Number(candidate.score.toFixed(3)),
        stages: [...new Set(candidate.evidences.map((item) => item.stage))],
        evidences: candidate.evidences.map((item) => ({
          stage: item.stage,
          detail: item.detail,
          radius_m: item.radius_m,
          weight: item.weight,
          tool: item.tool,
          tool_version: item.tool_version,
        })),
      }))

      if (candidateJson[0]) {
        evidenceLog.log(
          `Top candidate: ${candidateJson[0].lat.toFixed(5)}, ${candidateJson[0].lon.toFixed(5)} · score ${candidateJson[0].score.toFixed(3)} · ${candidateJson[0].evidences.length} evidence items`,
          'info',
          'CANDIDATE',
          candidateJson,
        )
      }

      for (const contradiction of analysis.result.contradictions) {
        evidenceLog.log(contradiction, 'error', 'VERIFICATION')
      }
      if (analysis.stage_errors.geoclip) {
        evidenceLog.log(`GeoCLIP unavailable: ${analysis.stage_errors.geoclip}`, 'error', 'GEOCLIP')
      }

      for (const [label, value] of [
        ['Capture time', analysis.metadata.datetime_original],
        ['Camera', [analysis.metadata.camera_make, analysis.metadata.camera_model].filter(Boolean).join(' ')],
        ['35 mm focal length', analysis.metadata.focal_length_35mm ? `${analysis.metadata.focal_length_35mm} mm` : null],
      ]) {
        if (value) evidenceLog.log(`${label}: ${value}`, 'info', 'METADATA')
      }

      const ocrText = analysis.ocr?.text?.trim()
      if (ocrText) evidenceLog.log(`OCR text detected: ${ocrText.slice(0, 500)}`, 'success', 'OCR')

      const clueStage = analysis.clue_extract
      if (clueStage?.ran) {
        evidenceLog.log(`VLM clues: ${clueStage.clues.join(', ')}`, 'success', 'VLM')
        if (clueStage.detail) evidenceLog.log(clueStage.detail, 'info', 'VLM')
        if (clueStage.recommended_next_tools?.length) {
          evidenceLog.log(`Recommended next tools: ${clueStage.recommended_next_tools.join(', ')}`, 'info', 'VLM')
        }
      } else if (clueStage?.gate_reason) {
        evidenceLog.log(`VLM gate: ${clueStage.gate_reason}`, 'info', 'VLM')
      }
    } catch (error) {
      evidenceLog.log(`Analysis failed: ${error.message}`, 'error', 'ANALYSIS')
      renderToolCards({ stages: { exif: 'completed', geoclip: 'failed' }, stage_errors: { geoclip: error.message } })
    }

    fitLeftPanelToPhoto()
  }

  dropZone.addEventListener('click', () => {
    if (!state.photoUploaded) photoInput.click()
  })
  dropZone.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && !state.photoUploaded) {
      event.preventDefault()
      photoInput.click()
    }
  })
  photoInput.addEventListener('change', () => {
    if (!state.photoUploaded) selectPhoto(photoInput.files[0])
  })

  dropZone.addEventListener('dragover', (event) => {
    event.preventDefault()
    if (!state.photoUploaded) dropZone.classList.add('dragging')
  })

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragging')
  })

  dropZone.addEventListener('drop', (event) => {
    event.preventDefault()
    dropZone.classList.remove('dragging')
    if (!state.photoUploaded) selectPhoto(event.dataTransfer.files[0])
  })

  window.addEventListener('resize', () => {
    if (!photoPreview.hidden) fitLeftPanelToPhoto()
  })
}