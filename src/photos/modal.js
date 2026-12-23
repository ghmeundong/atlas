export function initializePhotoModal(photoPreview, photoModal, photoModalImage) {
  function openPhotoModal() {
    if (!photoPreview.src || photoPreview.hidden) return
    photoModalImage.src = photoPreview.currentSrc || photoPreview.src
    photoModal.hidden = false
  }

  function closePhotoModal() {
    photoModal.hidden = true
    photoModalImage.removeAttribute('src')
    if (!photoPreview.hidden) photoPreview.focus({ preventScroll: true })
  }

  photoPreview.addEventListener('click', (event) => {
    event.stopPropagation()
    openPhotoModal()
  })

  photoModal.addEventListener('click', (event) => {
    if (event.target === photoModal) closePhotoModal()
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !photoModal.hidden) closePhotoModal()
  })
}