import './style.css'
import { getHealth } from './api.js'

const app = document.querySelector('#app')

app.innerHTML = `
  <header class="top-bar">
    <div>ATLAS 후보 요약</div>
    <div class="top-actions">
      <button type="button">저장</button>
      <button type="button">내보내기</button>
    </div>
  </header>
  <main class="workspace">
    <aside class="left-panel">
      <section class="image-panel" aria-label="입력 이미지">
        <div id="drop-zone">사진을 선택하거나 여기에 놓으세요</div>
      </section>
      <section class="evidence-log" aria-label="증거 타임라인">
        <h2>증거 타임라인</h2>
        <div id="evidence-list">아직 증거가 없습니다.</div>
      </section>
    </aside>

    <section class="center-panel">
      <div id="map" aria-label="지도">지도 영역</div>
      <div class="input-area">
        <div id="tool-input">도구 입력 영역</div>
        <button type="button">실행</button>
      </div>
    </section>

    <aside class="tool-panel">
      <h2>도구 추천</h2>
      <div id="tool-list">도구 레지스트리 대기 중</div>
    </aside>
  </main>
`

getHealth()
  .then((status) => {
    document.querySelector('.top-bar').dataset.core = status.status
  })
  .catch(() => {
    document.querySelector('.top-bar').dataset.core = 'offline'
  })
