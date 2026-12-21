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

GeoCLIP 후보 추론은 선택 설치입니다. 설치하지 않아도 EXIF 분석과 후보 보드는 동작하며, 해당 도구는 사용 불가 상태와 원인을 표시합니다. GeoCLIP 설치 후 첫 추론에서 사전학습 가중치를 내려받습니다.

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-geoclip.txt
```

GeoCLIP 공식 패키지는 Python 3.11 이상과 Pillow 13 이상이 필요합니다. 공식 Python 분류자는 3.13까지이며, Python 3.14에서는 PyTorch TorchScript deprecated 경고가 발생할 수 있습니다. PyTorch가 포함되므로 설치 용량과 첫 가중치 다운로드 용량이 큽니다.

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
