import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker-dev.mjs?url'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

const KOREA_CENTER = [127.8, 36.5]
const KOREA_CITIES = [
  ['Seoul', 126.9780, 37.5665],
  ['Busan', 129.0756, 35.1796],
  ['Incheon', 126.7052, 37.4563],
  ['Daegu', 128.6014, 35.8714],
  ['Daejeon', 127.3845, 36.3504],
  ['Gwangju', 126.8514, 35.1595],
  ['Jeju', 126.5312, 33.4996],
]

function koreaReferenceGrid() {
  const features = []
  for (let longitude = 124; longitude <= 130; longitude += 2) {
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[longitude, 33], [longitude, 39]] } })
  }
  for (let latitude = 33; latitude <= 39; latitude += 1) {
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[124, latitude], [130, latitude]] } })
  }
  return { type: 'FeatureCollection', features }
}

function circlePolygon([lon, lat], radiusMeters, points = 64) {
  const coordinates = []
  const earthRadius = 6378137
  for (let index = 0; index <= points; index += 1) {
    const angle = (index / points) * Math.PI * 2
    const dx = radiusMeters * Math.cos(angle)
    const dy = radiusMeters * Math.sin(angle)
    const longitude = lon + (dx / earthRadius) * (180 / Math.PI) / Math.cos(lat * Math.PI / 180)
    const latitude = lat + (dy / earthRadius) * (180 / Math.PI)
    coordinates.push([longitude, latitude])
  }
  return { type: 'Polygon', coordinates: [coordinates] }
}

function cameraFan([lon, lat], bearingDegrees, angleDegrees = 35) {
  const lengthMeters = 12000
  const halfAngle = angleDegrees / 2
  const earthRadius = 6378137
  const toPoint = (bearing) => {
    const angularDistance = lengthMeters / earthRadius
    const bearingRadians = bearing * Math.PI / 180
    const lat1 = lat * Math.PI / 180
    const lon1 = lon * Math.PI / 180
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angularDistance)
      + Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRadians),
    )
    const lon2 = lon1 + Math.atan2(
      Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(lat1),
      Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
    )
    return [lon2 * 180 / Math.PI, lat2 * 180 / Math.PI]
  }
  return {
    type: 'Polygon',
    coordinates: [[[lon, lat], toPoint(bearingDegrees - halfAngle), toPoint(bearingDegrees), toPoint(bearingDegrees + halfAngle), [lon, lat]]],
  }
}

function attachDraggableMapControl(map, element, handle, getObstacle) {
  let offsetX = 0
  let offsetY = 0
  let drag = null
  const edge = 8

  function clampPosition(left, top, width, height, mapBounds) {
    return {
      left: Math.max(mapBounds.left + edge, Math.min(mapBounds.right - width - edge, left)),
      top: Math.max(mapBounds.top + edge, Math.min(mapBounds.bottom - height - edge, top)),
    }
  }

  function rangesOverlap(start, end, obstacleStart, obstacleEnd) {
    return start < obstacleEnd && end > obstacleStart
  }

  function intersects(left, top, width, height, obstacle) {
    return left < obstacle.right
      && left + width > obstacle.left
      && top < obstacle.bottom
      && top + height > obstacle.top
  }

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('button')) return
    event.preventDefault()
    event.stopPropagation()
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    handle.setPointerCapture(event.pointerId)
    handle.classList.add('is-dragging')
  })

  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    event.preventDefault()
    event.stopPropagation()

    const current = element.getBoundingClientRect()
    const mapBounds = map.getContainer().getBoundingClientRect()
    const obstacle = getObstacle()?.getBoundingClientRect()
    const deltaX = event.clientX - drag.x
    const deltaY = event.clientY - drag.y
    let next = clampPosition(
      current.left + deltaX,
      current.top + deltaY,
      current.width,
      current.height,
      mapBounds,
    )

    if (obstacle) {
      if (rangesOverlap(current.top, current.bottom, obstacle.top, obstacle.bottom)) {
        if (deltaX > 0 && current.right <= obstacle.left && next.left + current.width > obstacle.left) {
          next.left = obstacle.left - current.width
        } else if (deltaX < 0 && current.left >= obstacle.right && next.left < obstacle.right) {
          next.left = obstacle.right
        }
      }

      if (rangesOverlap(next.left, next.left + current.width, obstacle.left, obstacle.right)) {
        if (deltaY > 0 && current.bottom <= obstacle.top && next.top + current.height > obstacle.top) {
          next.top = obstacle.top - current.height
        } else if (deltaY < 0 && current.top >= obstacle.bottom && next.top < obstacle.bottom) {
          next.top = obstacle.bottom
        }
      }

      next = clampPosition(next.left, next.top, current.width, current.height, mapBounds)
      if (intersects(next.left, next.top, current.width, current.height, obstacle)) {
        next = { left: current.left, top: current.top }
      }
    }

    offsetX += next.left - current.left
    offsetY += next.top - current.top
    element.style.transform = `translate(${offsetX}px, ${offsetY}px)`
    drag.x = event.clientX
    drag.y = event.clientY
  })

  const finishDragging = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    event.stopPropagation()
    drag = null
    handle.classList.remove('is-dragging')
  }
  handle.addEventListener('pointerup', finishDragging)
  handle.addEventListener('pointercancel', finishDragging)
}

export function initializeAtlasMap(mapElement, onCandidateChange) {
  const map = new maplibregl.Map({
    container: mapElement,
    style: {
      version: 8,
      sources: {},
      layers: [{ id: 'blank-background', type: 'background', paint: { 'background-color': '#0c0e10' } }],
    },
    center: KOREA_CENTER,
    zoom: 7,
  })

  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right')
  const navigationGroup = map.getContainer().querySelector('.maplibregl-ctrl-top-right .maplibregl-ctrl-group')
  if (navigationGroup) {
    const navigationHandle = document.createElement('div')
    navigationHandle.className = 'map-nav-drag-handle'
    navigationHandle.title = 'Drag to move map controls'
    navigationHandle.setAttribute('aria-label', 'Drag to move map controls')
    navigationGroup.prepend(navigationHandle)
    attachDraggableMapControl(map, navigationGroup, navigationHandle, () => map.getContainer().querySelector('.map-controls'))
  }

  const emptyPoint = { type: 'FeatureCollection', features: [] }

  async function enableVectorTiles(button = null) {
    if (map.getSource('openmaptiles')) {
      map.getContainer().querySelector('[data-action="online"]')?.remove()
      return
    }

    if (button) {
      button.disabled = true
      button.textContent = 'Loading vector map...'
    }

    try {
      const response = await fetch('https://tiles.openfreemap.org/styles/dark')
      if (!response.ok) throw new Error(`Vector map request failed: ${response.status}`)
      const vectorStyle = await response.json()
      const appStyle = map.getStyle()

      for (const layer of vectorStyle.layers) {
        if (layer.type !== 'symbol' || !layer.layout?.['text-field']) continue
        layer.layout['text-rotation-alignment'] = 'viewport'
        layer.layout['text-pitch-alignment'] = 'viewport'
      }

      map.setStyle({
        ...vectorStyle,
        sources: { ...vectorStyle.sources, ...appStyle.sources },
        layers: [
          ...vectorStyle.layers,
          ...appStyle.layers.filter((layer) => layer.id !== 'blank-background'),
        ],
      })

      map.getContainer().querySelector('[data-action="online"]')?.remove()
    } catch (error) {
      console.error(error)
      if (button) {
        button.disabled = false
        button.textContent = 'Enable vector map'
      }
    }
  }

  map.on('load', () => {
    if (map.getSource('candidate')) return

    map.addSource('candidate', { type: 'geojson', data: emptyPoint })
    map.addSource('ranked-candidate', { type: 'geojson', data: emptyPoint })
    map.addSource('candidate-radius', { type: 'geojson', data: emptyPoint })
    map.addSource('ranked-candidate-radius', { type: 'geojson', data: emptyPoint })
    map.addSource('evidence', { type: 'geojson', data: emptyPoint })
    map.addSource('contradictions', { type: 'geojson', data: emptyPoint })
    map.addSource('camera-direction', { type: 'geojson', data: emptyPoint })
    map.addSource('korea-grid', { type: 'geojson', data: koreaReferenceGrid() })
    map.addSource('korea-cities', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [
        ...KOREA_CITIES.map(([name, lon, lat]) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [lon, lat] } })),
      ] },
    })

    map.addLayer({ id: 'korea-grid-lines', type: 'line', source: 'korea-grid', paint: { 'line-color': '#30343a', 'line-width': 0.6, 'line-opacity': 0.9 } })
    map.addLayer({ id: 'korea-city-points', type: 'circle', source: 'korea-cities', paint: { 'circle-radius': 3, 'circle-color': '#8b95a1', 'circle-opacity': 0.75 } })

    KOREA_CITIES.forEach(([name, longitude, latitude]) => {
      const markerElement = document.createElement('div')
      markerElement.className = 'map-city-marker'
      const label = document.createElement('span')
      label.className = 'map-city-label'
      label.textContent = name
      markerElement.appendChild(label)
      new maplibregl.Marker({ element: markerElement, anchor: 'top', rotationAlignment: 'viewport' })
        .setLngLat([longitude, latitude])
        .addTo(map)
    })

    map.addLayer({ id: 'candidate-radius-fill', type: 'fill', source: 'candidate-radius', paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.12 } })
    map.addLayer({ id: 'candidate-radius-line', type: 'line', source: 'candidate-radius', paint: { 'line-color': '#2563eb', 'line-width': 2 } })
    map.addLayer({ id: 'ranked-candidate-radius-fill', type: 'fill', source: 'ranked-candidate-radius', paint: { 'fill-color': '#ff1a1a', 'fill-opacity': 0.16 } })
    map.addLayer({ id: 'ranked-candidate-radius-line', type: 'line', source: 'ranked-candidate-radius', paint: { 'line-color': '#ff1a1a', 'line-width': 2 } })
    map.addLayer({ id: 'candidate-points', type: 'circle', source: 'candidate', paint: { 'circle-radius': 7, 'circle-color': '#3b82f6', 'circle-stroke-color': '#2563eb', 'circle-stroke-width': 2 } })
    map.addLayer({ id: 'ranked-candidate-points', type: 'circle', source: 'ranked-candidate', paint: { 'circle-radius': 7, 'circle-color': '#ff1a1a', 'circle-stroke-width': 0 } })
    map.addLayer({ id: 'evidence-points', type: 'circle', source: 'evidence', paint: { 'circle-radius': 5, 'circle-color': '#f59e0b', 'circle-stroke-color': '#d97706', 'circle-stroke-width': 1 } })
    map.addLayer({ id: 'contradiction-points', type: 'circle', source: 'contradictions', paint: { 'circle-radius': 6, 'circle-color': '#ef4444', 'circle-stroke-color': '#991b1b', 'circle-stroke-width': 1 } })
    map.addLayer({ id: 'camera-direction-fill', type: 'fill', source: 'camera-direction', paint: { 'fill-color': '#fbbf24', 'fill-opacity': 0.16 } })
    map.addLayer({ id: 'camera-direction-line', type: 'line', source: 'camera-direction', paint: { 'line-color': '#f59e0b', 'line-width': 1 } })

    map.on('click', 'evidence-points', (event) => {
      const feature = event.features?.[0]
      if (!feature) return
      new maplibregl.Popup().setLngLat(feature.geometry.coordinates).setHTML(`<strong>${feature.properties.stage}</strong><br>${feature.properties.detail}`).addTo(map)
    })

    const alreadyApproved = sessionStorage.getItem('atlas-vector-map-approved') === '1'
    if (alreadyApproved) {
      enableVectorTiles()
    } else {
      window.setTimeout(() => {
        const approved = window.confirm('The viewed map region will be requested from OpenFreeMap servers. Enable the vector map with upright labels?')
        if (!approved) return
        sessionStorage.setItem('atlas-vector-map-approved', '1')
        enableVectorTiles()
      }, 100)
    }
  })

  let currentCandidate = null
  let cameraDirectionVisible = true
  let evidenceVisible = true

  function zoomForRadius(radiusMeters) {
    if (radiusMeters >= 100_000) return 7
    if (radiusMeters >= 50_000) return 8
    if (radiusMeters >= 10_000) return 9
    if (radiusMeters >= 5_000) return 10
    if (radiusMeters >= 1_000) return 12
    return 14
  }

  function focusCandidate(lat, lon, radiusMeters = 1000) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return

    let moved = false
    const move = () => {
      if (moved) return
      moved = true
      map.stop()
      map.flyTo({
        center: [lon, lat],
        zoom: zoomForRadius(radiusMeters),
        duration: 900,
        essential: true,
      })
    }

    if (typeof map.isStyleLoaded === 'function' && map.isStyleLoaded()) {
      move()
      return
    }

    map.once('style.load', move)
    window.setTimeout(move, 1500)
  }

  function setCameraDirection(lat, lon, bearing) {
    if (lat === null || lon === null || bearing === null) return
    const fan = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {},
        geometry: cameraFan([lon, lat], bearing, 35),
      }],
    }
    if (map.getSource('camera-direction')) {
      map.getSource('camera-direction').setData(fan)
    }
  }

  function clearCandidate() {
    currentCandidate = null
    if (map.getSource('candidate')) map.getSource('candidate').setData(emptyPoint)
    if (map.getSource('ranked-candidate')) map.getSource('ranked-candidate').setData(emptyPoint)
    if (map.getSource('candidate-radius')) map.getSource('candidate-radius').setData(emptyPoint)
    if (map.getSource('ranked-candidate-radius')) map.getSource('ranked-candidate-radius').setData(emptyPoint)
    onCandidateChange({ lat: null, lon: null, radius: null, confidence: 'unknown', source: null })
  }

  function setCandidate(lat, lon, options = {}) {
    const radius = options.radius || 1000
    const isRankedCandidate = !options.userPlacedPin
    currentCandidate = { lat, lon, radius }
    if (map.getSource('candidate')) {
      const point = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lon, lat] } }] }
      const radiusFeature = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: circlePolygon([lon, lat], radius) }] }
      map.getSource('candidate').setData(isRankedCandidate ? emptyPoint : point)
      map.getSource('ranked-candidate').setData(isRankedCandidate ? point : emptyPoint)
      map.getSource('candidate-radius').setData(isRankedCandidate ? emptyPoint : radiusFeature)
      map.getSource('ranked-candidate-radius').setData(isRankedCandidate ? radiusFeature : emptyPoint)
    }
    onCandidateChange({ lat, lon, radius, confidence: options.confidence || 'low', source: options.source || 'manual pin' })
  }

  map.on('click', (event) => {
    if (event.originalEvent.target.closest('.maplibregl-control-container')) return
    setCandidate(event.lngLat.lat, event.lngLat.lng, { userPlacedPin: true })
  })

  class MapControls {
    onAdd() {
      this.container = document.createElement('div')
      this.container.className = 'maplibregl-ctrl map-controls'
      this.container.innerHTML = `
        <div class="map-controls-header">
          <strong>Map layers</strong>
          <button type="button" class="map-controls-toggle" aria-label="Minimize map layers" title="Minimize map layers" aria-expanded="true">−</button>
        </div>
        <div class="map-controls-content">
          <label><input type="checkbox" data-layer="candidate" checked> Candidate</label>
          <label><input type="checkbox" data-layer="evidence" checked> Evidence</label>
          <label><input type="checkbox" data-layer="direction" checked> Camera direction</label>
          <button type="button" data-action="clear">Clear candidate</button>
          <button type="button" data-action="online">Enable vector map</button>
        </div>
      `
      const header = this.container.querySelector('.map-controls-header')
      const toggle = this.container.querySelector('.map-controls-toggle')
      const content = this.container.querySelector('.map-controls-content')
      const maximizeIcon = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M5 1H1V5M9 1H13V5M13 9V13H9M5 13H1V9" stroke="currentColor" stroke-width="1.25" stroke-linecap="square"/></svg>'
      attachDraggableMapControl(map, this.container, header, () => navigationGroup)

      toggle.addEventListener('click', () => {
        content.hidden = !content.hidden
        toggle.setAttribute('aria-expanded', String(!content.hidden))
        toggle.setAttribute('aria-label', content.hidden ? 'Expand map layers' : 'Minimize map layers')
        toggle.title = content.hidden ? 'Expand map layers' : 'Minimize map layers'
        toggle.innerHTML = content.hidden ? maximizeIcon : '−'
      })

      this.container.querySelector('[data-action="clear"]').addEventListener('click', clearCandidate)
      this.container.querySelector('[data-action="online"]').addEventListener('click', (event) => {
        const approved = window.confirm('The viewed map region will be requested from OpenFreeMap servers. Enable the vector map with upright labels?')
        if (!approved) return
        sessionStorage.setItem('atlas-vector-map-approved', '1')
        enableVectorTiles(event.target)
      })
      this.container.querySelector('[data-layer="candidate"]').addEventListener('change', (event) => {
        for (const id of ['candidate-radius-fill', 'candidate-radius-line', 'ranked-candidate-radius-fill', 'ranked-candidate-radius-line', 'candidate-points', 'ranked-candidate-points']) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', event.target.checked ? 'visible' : 'none')
        }
      })
      this.container.querySelector('[data-layer="evidence"]').addEventListener('change', (event) => {
        evidenceVisible = event.target.checked
        if (map.getLayer('evidence-points')) map.setLayoutProperty('evidence-points', 'visibility', evidenceVisible ? 'visible' : 'none')
      })
      this.container.querySelector('[data-layer="direction"]').addEventListener('change', (event) => {
        cameraDirectionVisible = event.target.checked
        for (const id of ['camera-direction-fill', 'camera-direction-line']) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', cameraDirectionVisible ? 'visible' : 'none')
        }
      })
      return this.container
    }
    onRemove() { this.container.remove() }
  }
  map.addControl(new MapControls(), 'top-right')

  return {
    map,
    setCandidate,
    focusCandidate,
    setCameraDirection,
    clearCandidate,
    setResult(result, evidence = []) {
      if (map.getSource('evidence')) {
        const evidenceFeatures = evidence.filter((item) => item.stage !== 'exif' && item.lat !== null && item.lon !== null).map((item) => ({
          type: 'Feature',
          properties: { stage: item.stage || 'evidence', detail: item.detail || '' },
          geometry: { type: 'Point', coordinates: [item.lon, item.lat] },
        }))
        map.getSource('evidence').setData({ type: 'FeatureCollection', features: evidenceFeatures })
      }
      if (map.getSource('contradictions')) {
        const contradictionFeatures = result.contradictions?.filter((item) => item.lat !== null && item.lon !== null).map((item) => ({
          type: 'Feature',
          properties: { stage: item.stage || 'contradiction', detail: item.detail || '' },
          geometry: { type: 'Point', coordinates: [item.lon, item.lat] },
        })) || []
        map.getSource('contradictions').setData({ type: 'FeatureCollection', features: contradictionFeatures })
      }
      if (result.camera) {
        const { longitude, latitude, bearing } = result.camera
        const fan = cameraFan([longitude, latitude], bearing, 35)
        if (map.getSource('camera-direction')) {
          map.getSource('camera-direction').setData(fan)
        } else {
          map.addSource('camera-direction', { type: 'geojson', data: fan })
          map.addLayer({ id: 'camera-direction-fill', type: 'fill', source: 'camera-direction', paint: { 'fill-color': '#fbbf24', 'fill-opacity': 0.16 } })
          map.addLayer({ id: 'camera-direction-line', type: 'line', source: 'camera-direction', paint: { 'line-color': '#f59e0b', 'line-width': 1 } })
        }
      } else {
        if (map.getSource('camera-direction')) {
          map.removeLayer('camera-direction-fill')
          map.removeLayer('camera-direction-line')
          map.removeSource('camera-direction')
        }
      }
    },
  }
}
