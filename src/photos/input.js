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

    evidenceLog.log(`Photo uploaded: ${uploadedPhoto.savedName}`, 'success')
    state.photoUploaded = true
    state.uploadedSavedName = uploadedPhoto.savedName
    dropZone.classList.add('locked')
    imagePanel.classList.add('uploaded')

    try {
      evidenceLog.log('Running local EXIF analysis...', 'info')
      renderToolCards({ stages: { exif: 'running', geoclip: 'running' } })
      const analysis = await analyzePhoto(uploadedPhoto.savedName)
      state.currentAnalysis = analysis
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
        )
        if (direction !== null) atlasMap.setCameraDirection(latitude, longitude, direction)
      } else {
        evidenceLog.log('EXIF analysis complete: no GPS coordinates found', 'info')
      }

      for (const candidate of analysis.candidates.slice(0, 10)) {
        const candidateStages = [...new Set(candidate.evidences.map((item) => item.stage))]
        evidenceLog.log(
          `Candidate ${candidate.lat.toFixed(5)}, ${candidate.lon.toFixed(5)} · ${candidateStages.join('+')} · score ${candidate.score.toFixed(3)}`,
          'info',
        )
      }
      for (const contradiction of analysis.result.contradictions) {
        evidenceLog.log(contradiction, 'error')
      }
      if (analysis.stage_errors.geoclip) {
        evidenceLog.log(`GeoCLIP unavailable: ${analysis.stage_errors.geoclip}`, 'error')
      }

      for (const [label, value] of [
        ['Capture time', analysis.metadata.datetime_original],
        ['Camera', [analysis.metadata.camera_make, analysis.metadata.camera_model].filter(Boolean).join(' ')],
        ['35 mm focal length', analysis.metadata.focal_length_35mm ? `${analysis.metadata.focal_length_35mm} mm` : null],
      ]) {
        if (value) evidenceLog.log(`${label}: ${value}`, 'info')
      }
    } catch (error) {
      evidenceLog.log(`Analysis failed: ${error.message}`, 'error')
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