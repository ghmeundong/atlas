ATLAS Architecture
Architecture and development guidelines for ATLAS (Automatic Tool-assisted Location Analysis System). Design background and decisions live in DESIGN.md.
Overview
ATLAS estimates where a photo was taken from a single image. Tools are executed by the user; the system analyzes the evidence board and recommends which tool to run next. This is a research project, not a commercial product.
System structure
Launch ATLAS
  └─ Electron main process (electron/)
       ├─ UI window (index.html + src/, Leaflet map)
       └─ Python core child process (atlas/server.py, FastAPI)
            ├─ Pipeline: auto-stage execution, candidate board, score combination
            ├─ Tool registry: tool declarations, execution modes, recommendation policy
            ├─ Stages: EXIF, GeoCLIP, OCR, infrastructure filter, skyline, shadow, ...
            ├─ Adapters: local execution, API, web tools
            └─ Data: public-data DBs, tile cache, model weights
UI ↔ Python: localhost HTTP/WebSocket
The entry point is Electron (JavaScript). On launch, Electron starts the Python core as a child process and terminates it on exit.
The Python core is a separate process: a model crash does not take down the UI, and reloading the UI does not reset the core.
During development, the Python server and Electron can be run separately.
Folder structure
ATLAS/
  index.html          # UI entry point
  src/
    main.js           # UI logic, Leaflet map, three-column layout
    api.js            # Communication with the Python server
    style.css
  public/             # Static assets
  electron/           # Electron main, Python child process management
  vite.config.js
  package.json
  atlas/              # Python core
    server.py         # FastAPI local server
    pipeline.py       # Auto-stage execution, candidate board, score combination
    registry.py       # Tool registry, execution modes, recommendation policy
    evidence.py       # Data models (Evidence, Candidate, GeoResult)
    adapters/
      local.py        # Local script/CLI execution
      api.py          # Map POI and public-data APIs
      web.py          # Open web tools, parse pasted results
    stages/
      exif.py
      geoclip_stage.py
      ocr_poi.py
      infra.py        # Crosswalk / node-link specification filter
      skyline.py      # DEM skyline matching
      shadow.py       # Sun position verification
  data/               # Public-data DBs, tile cache (not committed)
  models/             # Model weights (not committed, downloaded on first run)
  docs/
    DESIGN.md         # Final design
    ARCHITECTURE.md   # This document
    ui_sketch.jpg     # UI sketch
  tests/
Core design principles
These principles define the architecture. Changes that conflict with them require a deliberate design decision, recorded in DESIGN.md.
User executes, system recommends. Tools are run by the user. The system judges the current evidence and recommends the next tool. Do not turn this into an autonomous agent that chains tool calls on its own.
Three execution modes.
Auto: local tools with mechanical result interpretation. Run immediately on upload.
Confirm: tools that send photo or candidate data over the network. The system recommends and `Review and run` always inserts a terminal command. The user reviews the command and executes it with Enter; OCR, POI, facility, reverse-image, and future confirm-stage tools follow this same rule. Reverse-image provider opening and pasted-result registration are both explicit terminal commands.
Manual: tools that need user judgment or input (skyline matching, satellite/roadview comparison, resection).
No time limit. Runtime is not a constraint. Prefer accuracy over speed: larger models, higher quantization, and CPU offload are all acceptable. Do not add time budgets that cut off auto execution.
Evidence accumulation, not a waterfall. Each tool returns Evidence (coordinates, error radius, weight, explanation, attachments) that accumulates on the candidate board. A failed stage never stops the process. Contradicting evidence is penalized and stays visible.
Local first. Network tools run only in confirm mode and only after privacy masking (faces, license plates). Never call a network tool before masking.
Review, don't type. Inference inputs such as lane count, crosswalk stripe count, and shadow ratio are drafted by the system and corrected by the user. Do not build blank input forms. Every item offers unknown/skip.
No overconfidence. Results are always coordinates + error radius + confidence + evidence list. With no evidence, the output is "unknown". The percentage in the tool list is tool recommendation confidence, not candidate-place probability, capped at 95% until calibrated.
Data flow
On photo upload, auto-stage tools (EXIF, clue extraction, GeoCLIP, detection/crop, GeoCalib, masking, ...) run immediately.
Each tool returns Evidence.
The candidate board accumulates Evidence over grid cells: score += weight * exp(-d² / (2 * radius²)). Contradictions subtract score.
The registry recommends the next tool from the board state. Recommendation score is expected information gain over cost, with a penalty for repeating a category.
The auto stage ends only when a network tool is needed, candidates split into branches, or user input is required. Runtime is never a reason to stop.
Output: coordinates, error radius, confidence, evidence list.
UI layout (three columns)
Top bar: current candidate summary (coordinates / radius / confidence), save, export
Left: input image (with enlarged mode), evidence timeline log below. Clicking a log entry highlights the map pin.
Center: large map (candidate radius circle, evidence pins, layer toggles, contradictions in a different color, camera view-direction fan), user input area below (tool forms, measurement input, system questions, pasted web-tool results share this area)
Right: vertical tool recommendation list. Top 1-3 pinned, full catalog grouped by category below. Completed tools are checked; locked tools show the lock reason.
Core interfaces
Every stage follows a common interface.
class Stage(Protocol):
    name: str
    network: bool
    def run(self, photo: Photo, board: CandidateBoard) -> list[Evidence]: ...
Tool inputs are declared as JSON Schema; the UI form is generated from it and prefilled from board state.
Tool outputs are normalized to Evidence. Raw output stays collapsed; the summary (radius change + next recommendation) comes first.
Sessions and evidence are stored in SQLite for resume and export.
Adding a tool
Register it in atlas/registry.py: name, category, cost, network flag, prerequisite clues, produced clues, expected information gain.
Use one of the seven existing categories: metadata, candidate generation, text/POI, infrastructure, natural features, verification, preprocessing. Do not add a tool that duplicates an existing role; group alternatives under a category representative.
Execution mode is derived by rule: manual list, else network means confirm, else auto. Do not hardcode around it.
Output is Evidence. Do not leak tool-specific output formats into the UI.
Declare inputs as JSON Schema with defaults injected from the board.
Evidence weights (initial draft)
Evidence
Weight
Radius
EXIF GPS
5.0
30 m
Reverse image match
5.0
50 m
Facility ID lookup
4.0
50 m
Unique sign POI
3.0
100 m
High-scoring skyline match
3.0
200 m
Specification filter pass
1.5
500 m
GeoCLIP top-1
1.0
10 km
Shadow verification
+1.0 pass, -2.0 fail
-
Weights live in one place and are calibrated against test photos.
Models and data
Model stack follows DESIGN.md chapter 11. As a research project, non-commercial and research-license models (StreetCLIP, Depth Anything V2 Large, PeakNav, ...) are acceptable. PIGEON is excluded because its weights are not public.
Model weights are not committed. They live in models/, downloaded on first run and cached.
Models run sequentially, not resident at the same time. Development PC baseline: ~8.8 GB VRAM, 16 GB RAM.
The VLM (Qwen2.5-VL-7B) runs via Ollama/llama.cpp GGUF quantization; auto-stage tools (GeoCLIP, OCR, GeoCalib) run directly on ONNX/PyTorch. OCR runs on CPU to avoid GPU contention.
Public data is downloaded into local DBs with source and reference date recorded. Heavy nationwide data (precise road maps, satellite, DEM) is cached per candidate region only.
Utility pole numbers have no public database, so coordinate lookup by pole number is impossible. Poles are used only as specification lengths for shadow calculations.
Development guidelines
Keep the Sketchybook-style Vite vanilla structure (index.html + src/ + public/ + electron/). Do not introduce a frontend framework.
The UI never imports Python modules directly; all communication goes through the FastAPI local server.
Follow the style of the file being edited. Check whether the existing structure covers a need before adding new abstractions.
Code identifiers in English; comments, documentation, and UI text in Korean.
Keep weights and thresholds in one place (registry/config), not scattered across modules.
Do not swallow errors. A tool failure leaves its cause and a suggested alternative in the evidence timeline.
Never rerun the same tool with the same input. Execution history stays on the board.
Verify changes by running them. Do not claim something works without checking.
When a design decision changes, update DESIGN.md and this document in the same commit. Do not let the docs go stale.
Commit messages in Korean, one line: what changed and why.
MVP roadmap
MVP-1: EXIF + GeoCLIP (Korea gallery) + candidate board + tool card UI + result output
MVP-2: OCR + POI search, facility ID pattern matching, confirm-stage adapters
ㄱMVP-2.5: Validate external-service paths; add confirm-stage manual reverse-image search and clue-gated local VLM extraction. Run a 20-photo diagnostic immediately after MVP-2; keep it diagnostic, not calibration.
MVP-3: Crosswalk/node-link DBs and specification filter, user inference input UI
MVP-4: Skyline matching + shadow verification + satellite/roadview comparison, confidence calibration

MVP-2.5 scope and gates
Before implementation, validate the Lens/Yandex user-mediated workflow and select a primary/fallback, or defer reverse-image support to pasted URLs/descriptions only. Check POI API access/quotas/retention terms and record roadview, satellite-tile, and crosswalk-data restrictions in `docs/DATA.md`. Do not claim an automated reverse-image API or cache data with unclear permissions.

Run local `clue_extract` only after lightweight first-pass analysis indicates it can resolve missing GPS, split candidates, or unlock a relevant tool. Reverse-image search requires explicit approval; show the outbound image and destination, accept pasted results, and preserve raw result provenance. Add `source_group`, `tool`, `run_id`, `tool_version`, `attachments`, and `raw_output_ref` to evidence provenance. Online map tiles are separately approved because the candidate region is disclosed to the tile provider; cache only as permitted by provider terms. MVP-2.5 does not include paid API automation or full confidence calibration, which remains in MVP-4.
Do not build features from a later MVP early. Interfaces (Evidence, registry registration) are final-form from the start.