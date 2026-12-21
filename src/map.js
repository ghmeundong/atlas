import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export function initializeAtlasMap(mapElement, onCandidateChange) {
  const map = L.map(mapElement, {
    center: [36.5, 127.8],
    zoom: 7,
    zoomControl: true,
  })

  const baseTile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map)

  let candidateMarker = null
  let candidateCircle = null
  let evidenceLayer = L.featureGroup().addTo(map)
  let contradictionLayer = L.featureGroup().addTo(map)
  let cameraDirection = null

  const radiusMeters = 1000

  function clearCandidate() {
    if (candidateMarker) {
      map.removeLayer(candidateMarker)
      candidateMarker = null
    }
    if (candidateCircle) {
      map.removeLayer(candidateCircle)
      candidateCircle = null
    }
    if (cameraDirection) {
      map.removeLayer(cameraDirection)
      cameraDirection = null
    }
    onCandidateChange({ lat: null, lon: null, radius: null, confidence: 'unknown', source: null })
  }

  function setCandidate(lat, lon, options = {}) {
    clearCandidate()

    candidateMarker = L.circleMarker([lat, lon], {
      radius: 7,
      color: '#2563eb',
      fillColor: '#3b82f6',
      fillOpacity: 0.9,
      weight: 2,
    }).addTo(map)

    candidateCircle = L.circle([lat, lon], {
      radius: options.radius || radiusMeters,
      color: '#2563eb',
      fillColor: '#3b82f6',
      fillOpacity: 0.12,
      weight: 2,
    }).addTo(map)

    candidateMarker.bindTooltip('Selected candidate', { permanent: false })
    onCandidateChange({
      lat,
      lon,
      radius: options.radius || radiusMeters,
      confidence: options.confidence || 'low',
      source: options.source || 'manual pin',
    })
  }

  map.on('click', (event) => {
    setCandidate(event.latlng.lat, event.latlng.lng)
  })

  const controls = L.control({ position: 'topright' })
  controls.onAdd = () => {
    const container = L.DomUtil.create('div', 'map-controls')
    container.innerHTML = `
      <strong>Map layers</strong>
      <label><input type="checkbox" data-layer="candidate" checked> Candidate</label>
      <label><input type="checkbox" data-layer="evidence" checked> Evidence</label>
      <label><input type="checkbox" data-layer="contradictions" checked> Contradictions</label>
      <label><input type="checkbox" data-layer="direction" checked> Camera direction</label>
      <button type="button" data-action="clear">Clear candidate</button>
    `

    L.DomEvent.disableClickPropagation(container)

    container.querySelector('[data-action="clear"]').addEventListener('click', clearCandidate)

    container.querySelector('[data-layer="candidate"]').addEventListener('change', (event) => {
      const visible = event.target.checked
      if (candidateMarker) visible ? candidateMarker.addTo(map) : map.removeLayer(candidateMarker)
      if (candidateCircle) visible ? candidateCircle.addTo(map) : map.removeLayer(candidateCircle)
    })

    container.querySelector('[data-layer="evidence"]').addEventListener('change', (event) => {
      event.target.checked ? evidenceLayer.addTo(map) : map.removeLayer(evidenceLayer)
    })

    container.querySelector('[data-layer="contradictions"]').addEventListener('change', (event) => {
      event.target.checked ? contradictionLayer.addTo(map) : map.removeLayer(contradictionLayer)
    })

    container.querySelector('[data-layer="direction"]').addEventListener('change', (event) => {
      if (!cameraDirection) return
      event.target.checked ? cameraDirection.addTo(map) : map.removeLayer(cameraDirection)
    })

    return container
  }
  controls.addTo(map)

  const resetControl = L.control({ position: 'bottomright' })
  resetControl.onAdd = () => {
    const button = L.DomUtil.create('button', 'map-reset-button')
    button.type = 'button'
    button.textContent = 'Reset view'
    button.title = 'Reset to Korea'
    button.addEventListener('click', () => map.setView([36.5, 127.8], 7))
    L.DomEvent.disableClickPropagation(button)
    return button
  }
  resetControl.addTo(map)

  return {
    map,
    baseTile,
    evidenceLayer,
    contradictionLayer,
    setCandidate,
    clearCandidate,
    setResult(result, evidence = []) {
      evidenceLayer.clearLayers()
      for (const item of evidence) {
        if (item.lat === null || item.lon === null) continue
        const marker = L.circleMarker([item.lat, item.lon], {
          radius: item.stage === 'exif' ? 6 : 4,
          color: item.stage === 'exif' ? '#38bdf8' : '#f59e0b',
          fillOpacity: 0.8,
          weight: 1,
        })
        marker.bindPopup(`${item.stage.toUpperCase()} · ${item.detail}`)
        evidenceLayer.addLayer(marker)
      }

      if (result.lat === null || result.lon === null) {
        clearCandidate()
        return
      }
      setCandidate(result.lat, result.lon, {
        radius: result.radius_m,
        confidence: result.confidence,
        source: 'analysis result',
      })

      const points = evidence
        .filter((item) => item.lat !== null && item.lon !== null)
        .map((item) => [item.lat, item.lon])
      if (points.length > 1) {
        map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 12 })
      } else {
        map.setView([result.lat, result.lon], result.radius_m < 1000 ? 13 : 9)
      }
    },
    focusCandidate(lat, lon, radius = radiusMeters) {
      const zoom = radius < 1000 ? 13 : radius < 20_000 ? 9 : 7
      map.setView([lat, lon], zoom)
    },
    setCameraDirection(lat, lon, bearingDegrees, angleDegrees = 35) {
      if (cameraDirection) map.removeLayer(cameraDirection)

      const start = L.latLng(lat, lon)
      const lengthMeters = 12000
      const halfAngle = angleDegrees / 2
      const toPoint = (bearing) => {
        const earthRadius = 6378137
        const angularDistance = lengthMeters / earthRadius
        const bearingRadians = bearing * Math.PI / 180
        const lat1 = lat * Math.PI / 180
        const lon1 = lon * Math.PI / 180
        const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angularDistance)
          + Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRadians))
        const lon2 = lon1 + Math.atan2(
          Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(lat1),
          Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
        )
        return [lat2 * 180 / Math.PI, lon2 * 180 / Math.PI]
      }

      cameraDirection = L.polygon([
        start,
        toPoint(bearingDegrees - halfAngle),
        toPoint(bearingDegrees),
        toPoint(bearingDegrees + halfAngle),
      ], {
        color: '#f59e0b',
        fillColor: '#fbbf24',
        fillOpacity: 0.16,
        weight: 1,
      }).addTo(map)
    },
  }
}
