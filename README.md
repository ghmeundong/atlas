# ATLAS

Automatic Tool-assisted Location Analysis System

## 구조

- `electron/`: Electron 메인 프로세스와 Python 코어 실행 관리
- `src/`: 바닐라 JavaScript UI와 FastAPI 통신 로직
- `atlas/`: FastAPI 코어, 파이프라인, 레지스트리, 단계 및 어댑터
- `data/`: 로컬 공개 데이터베이스와 캐시
- `models/`: 로컬 모델 가중치

## 설치

```powershell
npm install
python -m pip install -r requirements.txt
```

## 개발 실행

한 번에 Python 코어, Vite UI, Electron을 실행합니다.

```powershell
npm start
```

개별 실행이 필요하면 다음 명령을 사용합니다.

터미널 1에서 Python 코어를 실행합니다.

```powershell
npm run core
```

터미널 2에서 UI를 실행합니다.

```powershell
npm run dev
```

터미널 3에서 Electron을 실행합니다.

```powershell
npm run electron
```

## 빌드

```powershell
npm run build
```
