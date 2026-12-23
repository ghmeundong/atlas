ATLAS — Photo Geolocation Program: Final Design
ATLAS: Automatic Tool-assisted Location Analysis System
Date: 2026-12-20
Version: 1.1
Related code: atlas/tools_registry.py
1. Purpose and scope
Given a single photo, estimate where it was taken and output not just coordinates but also an error radius, confidence, and the list of supporting evidence.
Runs locally by default. The photo does not leave the device.
Intended for locating the user's own photos or photos used with permission.
Non-goals: real-time tracking, face recognition, license-plate owner lookup, guaranteeing exact coordinates for photos without EXIF.
2. Roles and execution modes
The user executes tools; the AI only judges and recommends the next tool. Until tool selection gets complicated, however, tools run automatically as soon as a photo is uploaded.
Mode
Criterion
Tools
Auto (on upload)
Local execution, mechanical result interpretation. Runtime is not a constraint — accuracy wins even if slow
EXIF, file metadata, clue extraction, GeoCLIP, object detection/crop, GeoCalib, privacy masking, lookup tables, depth estimation, night-sky tool. After candidates narrow, infrastructure filter and shadow verification also run automatically (second wave)
Confirm (AI recommends + one click)
Tools that send data over the network
Sign POI search, facility ID lookup, reverse image search, map tools, environmental records, overlay renderer
Manual (user judgment/input)
Scan range, candidate selection, or point marking required
Skyline matching, satellite matching, roadview matching, resection
Conditions for leaving auto execution and switching to recommendation mode (any one triggers):
Photo or candidate data leaves the device (network tool)
Candidates split into two or more places and the next choice depends on interpreting results
User input is required (marking points, setting range, API key)
Long runtime is not a stopping condition. Slow but accurate choices — larger models, higher quantization, CPU offload — are allowed, with progress shown in the log.
Early exit: if EXIF GPS exists and does not contradict GeoCLIP and shadow verification, finish in the auto stage and skip the rest.
3. Design principles
Certain and cheap first, hard and expensive later. EXIF → AI candidates → OCR → infrastructure → natural features.
Evidence accumulation, not serial abort. Each tool returns candidate points with confidence; the candidate board sums the scores. If one tool fails, the next carries on.
Contradictions are penalized. Evidence pointing to different places lowers confidence and stays in the output.
Results always carry an error radius and grounds. Coordinate-only output is forbidden.
Local first, network only with explicit approval. Every tool declares a network attribute.
Every conclusion cites the executed tool and its output file.
4. Overall structure
Photo upload
  │
  ├─ [Auto] EXIF · file metadata · clue extraction · GeoCLIP
  │         object detection/crop · GeoCalib · masking · lookup tables
  │                              │
  │                              ▼
  │                        Candidate board (score accumulation)
  │                              ▲
  ├─ [Confirm] reverse image · sign POI · facility ID · map tools
  ├─ [Auto wave 2] infrastructure spec filter · shadow verification
  └─ [Manual] skyline matching · satellite/roadview matching · resection
              │
              ▼
     Result: coordinates + error radius + confidence + evidence list
              (AI recommends the next tool at every step)
5. Stage design
5.1 EXIF and file metadata (auto)
Extracted: GPS latitude/longitude, GPSImgDirection (camera bearing), DateTimeOriginal + timezone, focal length (35mm equivalent), device model, filename patterns, thumbnail EXIF, edit traces
GPS, when present, is a strong candidate with a 10-50 m error radius. EXIF can be stripped or forged, so it is cross-validated against later evidence instead of treated as final. Photos that passed through social media usually have no EXIF
Implementation: piexif or exifread (pure Python, local)
5.2 Clue extraction and candidate region generation (auto)
Clue extraction (VLM): extracts sign language, driving side, vegetation, architecture, weather, and the presence of mountains, shadows, and crosswalks as structured clue flags. This decides which tools open next.
GeoCLIP: outputs top-k candidate coordinates with probabilities. Error radius is set to several km to tens of km.
Korea gallery replacement: swap the default worldwide gallery for a Korean grid. Assign a coordinate tensor to model.gps_gallery.
import numpy as np
import torch
from geoclip import GeoCLIP

# ~1 km grid over the Korea bounding box (lat step 0.01 deg ≈ 1.11 km, lon step 0.0125 deg ≈ 1.1 km)
lats = np.arange(33.0, 38.7, 0.01)
lons = np.arange(124.5, 130.1, 0.0125)
grid = np.array([(la, lo) for la in lats for lo in lons], dtype=np.float32)
# TODO: remove sea points with a land mask (~250k points → ~100k on land)

model = GeoCLIP()
model.gps_gallery = torch.tensor(grid)
coords, probs = model.predict("photo.jpg", top_k=10)
A 1 km grid is the sweet spot. Finer grids give negligible accuracy gains
A uniform grid includes mountains and sea. Weighting by population grid or OSM place nodes reduces distribution bias
A Korea-only gallery forces foreign photos into Korea. Safer: worldwide gallery for the first pass, Korea gallery for second-pass refinement. Probabilities are softmax within a gallery and not comparable across galleries
predict runs the whole gallery through the location encoder every time. Precomputing and caching gallery embeddings (100k × 512) speeds up repeated inference
GeoCalib: estimates field of view and tilt from a single photo when EXIF is absent. A prerequisite for skyline and shadow geometry, so it belongs to the auto stage.
Object detection/crop: finds signs, signposts, utility poles, manholes, and shadow regions, then crops and enlarges them. Preprocessing for OCR and specification measurement.
Privacy masking: face and license-plate blur. A prerequisite for network tools.
5.3 OCR and public-information search (confirm)
Read text in the photo and search public information on maps. OCR itself is local (auto); only the search is confirm-stage. Search is restricted to the candidate region to reduce false positives.
Target
Lookup source
Strength
Sign business name
Map POI (OSM Overpass / Kakao·Naver local API)
Medium (many same-name stores)
Phone number (with area code)
POI search, area code as regional filter
Medium-strong
Bus stop number/name
Public-data bus stop DB
Strong (unique ID)
Utility pole plate
No public DB — lookup impossible, spec length only for shadow calculation
Weak
Bridge nameplate, milestone km
Road data
Strong
Road-name address plate
Address DB
Strong
OCR engine: PaddleOCR Korean model (see chapter 11)
Reverse image search: if the same photo exists on the web, its source can pin the location. The photo is sent externally, so this is confirm-stage
Privacy: license plates and faces are never used as location evidence and are masked in output
5.4 Infrastructure specification filter (auto wave 2)
Even without text, standardized infrastructure can filter candidates.
Crosswalks: filter candidates by lane count, width, extension, signals, and traffic islands from the national crosswalk standard dataset. In the photo, extension is estimated from stripe count. Extension is a continuous value, so it works like a fingerprint
Road structure: lane counts and intersection connectivity from ITS standard node-link data. The combination of lane counts in four directions and the angles between roads form a distinctive pattern
Signs: panel size and installation-height standards by type (caution/regulatory sign bottom 100-210 cm, circular diameter 60/90 cm, triangular side 90/120 cm). Combined with shadow length, this gives the reference height for sun-altitude calculation
Utility poles: concrete pole specs 8/10/12/14/16 m; above-ground height subtracts the buried part (10 m → ~8.3 m, 12 m → ~10 m, 14 m → ~11.6 m, 16 m → ~13.5 m). The number plate often states the nominal length
Manholes: municipality logo/text filters down to city/county level
Precise road map (National Geographic Information Institute): 3D geometry of lanes, stop lines, road markings. Coverage centers on expressways and major roads
Caution: public data comes from local governments, so regional omissions and timing differences exist. If no candidate appears, record "not in data" and move on.
5.5 Natural features: skyline matching (manual)
Runs only after the candidate region has narrowed. A nationwide scan explodes computationally.
Extract the skyline outline from the photo: classical image processing or the Crestline model. Crestline was trained on the Swiss Alps, so Korean mountains need validation
For each candidate point, render a 360° horizon from elevation data and compare with the photo skyline. This follows geo-sleuth's terrain.py approach; tile caching enables offline execution
EXIF focal length or GeoCalib field of view, plus camera bearing, shrink the search space
A skyline alone gives a sight line; it must intersect other evidence (road, river, building) to become a point
Supporting clues: vegetation, geology, coastline shape
5.6 Verification (auto wave 2 + manual)
Shadow/time check: compute sun azimuth and altitude from candidate location and capture time, compare with shadow direction and length in the photo. Sun altitude = arctan(object height ÷ shadow length). Without EXIF time, this stage reverse-estimates the time window
Satellite/roadview comparison: compare road and building layout in the photo against satellite tiles and roadview at the candidate point. Embedding similarity can automate scoring
Resection: compute camera position from the intersection of bearing lines to 2-3 identified map points
Verification overlay: render terrain, satellite tile, and view-direction fan from the candidate location and overlay with the photo
Final output: coordinates, error radius, confidence grade, per-evidence contribution, contradictions
6. Tool registry
22 tools declare cost, network use, prerequisite clues, expected information gain, and role category. Given the candidate board state, the registry recommends the next tool by information gain over cost, penalizing repeated categories so recommendations do not cluster. It also provides per-tool state (done / available / locked + reason). Implementation lives in tools_registry.py.
Tool
Mode
Role
exif
Auto
Extract GPS, capture time, bearing, focal length
file_metadata
Auto
Filename patterns, thumbnail EXIF, edit traces
clue_extract
Auto
VLM clue structuring
geoclip
Auto
Candidate region generation (Korea gallery)
detect_crop
Auto
Object detection, then crop/enlarge
geocalib
Auto
Field of view and tilt estimation
privacy_mask
Auto
Face and license-plate blur
lookup_tables
Auto
Area codes, postal codes, bus routes, municipality logos
infra_filter
Auto wave 2
Lane count, crosswalk extension, sign spec filter
shadow_check
Auto wave 2
Shadow + time sun-position cross-check
depth_estimate
Auto
Distance-ratio estimation from relative depth
night_sky
Auto
Moon phase and constellations for time/latitude
ocr_poi
Confirm
Sign OCR → map POI search
facility_id_lookup
Confirm
Bus stop, pole, bridge ID lookup
reverse_image
Confirm
Reverse image search
map_tools
Confirm
Reverse geocoding, Overpass, administrative areas, coordinate conversion
env_records
Confirm
Past weather, tides, flowering dates to narrow the date
overlay_render
Confirm
Verification overlay image generation
skyline_match
Manual
DEM skyline rendering comparison scan
satellite_match
Manual
Satellite tile comparison
roadview_match
Manual
Roadview comparison
resection
Manual
Bearing-line intersection position calculation
Selection policy:
Cheap tools first; network and expensive tools only after candidates narrow
Never rerun the same tool with the same input
Network tools stay blocked in recommendations until privacy masking is done
Stop condition: report the current board state when confidence reaches high or candidates converge to one
7. Data model and score combination
@dataclass
class Evidence:
    stage: str            # "exif" | "geoclip" | "ocr_poi" | "infra" | "skyline" | "shadow"
    lat: float | None
    lon: float | None
    radius_m: float       # error radius this evidence claims
    weight: float         # base weight (per-stage reliability)
    detail: str           # human-readable grounds
    network: bool         # whether the network was used

@dataclass
class Candidate:
    lat: float
    lon: float
    score: float
    evidences: list[Evidence]

@dataclass
class GeoResult:
    lat: float
    lon: float
    radius_m: float
    confidence: str       # "high" | "medium" | "low"
    candidates: list[Candidate]
    contradictions: list[str]
Score combination: candidates are grouped into 100 m grid cells, and each piece of evidence distributes score through a distance kernel: score += weight * exp(-d² / (2 * radius²))
Initial per-stage weights, to be tuned on a test set.
Evidence
Weight
Typical radius
EXIF GPS
5.0
30 m
Reverse image match
5.0
50 m
Facility ID (bus stop, pole number)
4.0
50 m
Sign POI (unique in candidate region)
3.0
100 m
Skyline match (high score)
3.0
200 m
Infrastructure spec filter pass
1.5
500 m
GeoCLIP top-1
1.0
10 km
Shadow verification pass
+1.0 bonus / -2.0 on failure
-
The final error radius comes from the spread of top candidate scores. If candidates split into two places, widen the radius or present multiple candidates.
8. Databases to prepare
Frequently used reference data is downloaded in advance into local DBs; network lookup happens only in confirm mode. Preparation order follows MVP order.
8.1 Essential (MVP-1~2)
DB
Use
Source
Form / size
Update
GeoCLIP Korea gallery
Candidate region generation
Generated in-house
~100k coordinates + embedding cache
Fixed
Land/administrative boundaries
Remove sea from gallery, reverse geocoding, area determination
NGII / public-data administrative boundaries
Polygon shapefile
Yearly
Lookup table bundle
Area codes, postal codes, plate region codes, bus route areas, subway stations
Public data, per item
Small tables (a few MB)
Yearly
Session/evidence DB
Candidate board, tool execution records, result export
Built in-house
A few MB per session
Real time
Model weight store
All chapter-11 models
Each model's distribution channel
~1 GB+ total, first-run download + cache
Per version
8.2 Infrastructure and POI (MVP-2~3)
DB
Use
Source
Form / size
Update
National crosswalk standard data
Filter candidates by lane count, width, extension, signals, traffic islands
Public Data Portal
Nationwide crosswalk records
Per municipality, omissions/timing vary
ITS standard node-link
Road segment lane counts, intersection connectivity comparison
ITS National Transport Information Center
Node/link GIS
Quarterly
Precise road map
3D geometry of lanes, stop lines, signs
National Geographic Information Institute
Expressways/major roads, large
Per segment
Business registry data
Find same-name stores in the candidate region by sign name
Small Enterprise and Market Service
Millions of nationwide business records
Quarterly
Bus stop information
Coordinate lookup by stop number/name
National public transport center, municipalities
Bus stop records
As needed
Bridge information
Bridge nameplate → location
National bridge information system, public data
Bridge records
Yearly
Infrastructure spec tables
Sign installation heights/panel sizes by type, pole nominal lengths/burial depth, crosswalk stripe 30-40 cm, etc.
Road Traffic Act rules and installation guidelines, KEPCO specs
Small tables (compiled manually)
On regulation change
Manhole municipality logo references
Identify municipality from manhole cover design
Collected manually
Hundreds of reference images
As needed
Caution: utility pole computerization numbers have no public DB, so coordinates cannot be looked up by number. Poles are used only as specification lengths for shadow calculation; ID lookup starts with facilities that have public data, such as bus stops and bridges.
8.3 Natural features and verification (MVP-4)
DB
Use
Source
Form / size
Update
DEM elevation tile cache
360° horizon calculation for skyline matching
AWS Terrain Tiles, etc.
Candidate regions only, tens of MB per region
Fixed
Satellite tile cache
Satellite comparison and overlay rendering at candidate points
Satellite tile services, terms to check
Candidate regions only
Mind capture dates
Reference photo embedding DB
Similarity comparison with roadview/street photos
Self-collected geotagged photos
Embedding vectors
As needed
Past weather data
Compare capture-day weather, snow, fog
Korea Meteorological Administration past data
Lookup API + cache
Real time
Tide data
Compare tide state in coastal photos
Korea Hydrographic and Oceanographic Agency
Lookup API + cache
Real time
8.4 Evaluation
DB
Use
Source
Form / size
Update
Test set
Calibrate accuracy, confidence, recommendation confidence
Own photos with EXIF removed + ground-truth coordinates
20+ each for urban/suburban/mountain/coastal
Added over time
Preparation principles
Convert public data into local DBs and record the original source and reference date alongside
Do not download heavy nationwide data (precise road maps, satellite, DEM); cache per candidate region only
API keys are entered once in settings; lookup results are cached in the session DB to reduce repeat queries
Licenses and terms differ per DB; check each item before distribution, especially satellite tiles and OSM
9. Tool UX
Screen layout (three columns)
UI sketch:
Photo geolocation UI sketch
Top-left input image, bottom-left log, center map (blue circle is the candidate radius, red dot the candidate point), bottom-center input field with send button, right-side tool recommendation list. Percentages in the right list are tool recommendation confidence.
┌──────────────────────────────────────────────────────────────┐
│ Top bar: current candidate summary (coords·radius·confidence)│
│          · save · export                                     │
├──────────────┬───────────────────────────┬───────────────────┤
│ Input image  │ Map (large)               │ Tool list         │
│ (clue marks) │ radius circle · pins      │ (vertical, ranked)│
│              │ view-direction fan        │                   │
├──────────────┤                           │                   │
│ Log          ├───────────────────────────┤                   │
│ (evidence    │ User input field          │                   │
│  timeline)   │ (measurements · questions │                   │
│              │  · pasted results)        │                   │
└──────────────┴───────────────────────────┴───────────────────┘
Top-left image: clue highlights. Measurement work such as counting stripes or marking shadow points needs an enlarged mode
Bottom-left log: evidence timeline. Clicking an entry highlights the corresponding map pin
Center map: each successful tool adds an evidence pin and shrinks the candidate radius circle. Per-evidence layer toggles, contradictions in a different color, camera view-direction fan
Bottom-center input field: the selected tool's input form opens here; shared for measurement input, system questions, and pasting web-tool results
Right tool list: ranked by AI recommendation, each item numbered with a recommendation confidence %. Confidence is recommendation strength, not actual success probability. Cap at 95% until calibrated on the test set. Top 1-3 pinned, full catalog by category below. Completed tools checked, locked tools show the lock reason
Tool catalog principle: keep as many helpful tools selectable as possible without overlapping roles. Same-role tools are grouped as one category representative plus alternatives, and the registry carries a category field so recommendations do not cluster in one category
Narrow screens collapse to map/image/tool tabs
Tools differ in usage, so users see them all as identical tool cards. Adapters absorb the per-tool differences.
Tool card composition
Name, one-line role, badges (auto/confirm/manual, network use, expected time)
Why this tool now, in one line
Input form: prefilled from candidate board state. The user should never copy and paste
One run button. Progress while running; on failure, the cause and an alternative tool recommendation
Result summary: how the candidate radius changed + next recommendation. Raw output stays collapsed
Three adapters
Adapter
Target
Behavior
Local execution
Python function/CLI tools
Run via subprocess, parse stdout/file output into Evidence
API
Map POI, public data, etc.
Key entered once in settings; adapter converts request/response
Web tool
Browser services such as reverse image search
Open a URL with inputs prefilled, provide a result paste box. Parse pasted results into the board
Inputs are declared per tool as JSON Schema; the GUI form is generated automatically with defaults injected from board state. All tool outputs convert to Evidence, enter the board, and are visualized as map pins and radius changes. Sessions are stored in SQLite for resume and report export.
Values the user must infer and enter
Details such as road length, lane count, stripe count, and shadow ratio ultimately require a human looking at the photo. Principles to reduce that burden:
Review, don't type: detection and the VLM produce estimates first; the user only fixes what is wrong. Never start from a blank field
Mark directly on the photo: tap each stripe to count; tap the shadow endpoint and object top/bottom to auto-compute the ratio. No mental arithmetic followed by typing numbers
Choices and range input: lane count and sign type as chips, lengths as sliders. Ranges are accepted without exact values, and evidence weight drops automatically with uncertainty
The system applies standards: the user only counts. Stripe/gap 30-40 cm, lane width, sign installation height, and other standard specs are applied from the DB to convert counts into real-length ranges
Unknown is allowed: every item has unknown/skip. A wrong confident value is worse than unknown
One question at a time: ask with an enlarged crop of the relevant region, plus an example image showing what to count
Input validation: values that contradict other evidence are questioned once before saving
10. Module structure
Language split: Python core + Electron UI. The model ecosystem is Python, so the core (model execution, candidate board, tool registry, DBs) is Python, communicating with the UI through a FastAPI local server. The UI is Electron + Leaflet map implementing the three-column layout and tool cards. MVP-1 validates the core only, as a Python CLI.
atlas/
  __init__.py
  pipeline.py        # auto-stage execution, candidate board, score combination
  registry.py        # tool registry, execution modes, recommendation policy
  evidence.py        # data models
  adapters/
    local.py         # local script/CLI execution
    api.py           # map POI, public-data APIs
    web.py           # open web tools + parse pasted results
  stages/
    exif.py
    geoclip_stage.py
    ocr_poi.py
    infra.py           # crosswalk/node-link filter
    skyline.py         # DEM skyline matching
    shadow.py          # sun position verification
  data/
    crosswalk.db       # national crosswalk standard data (SQLite)
    nodelink.db        # ITS standard node-link
    terrain_cache/     # elevation tile cache
  models/              # GeoCLIP and other weights (downloaded on first run)
Every stage follows a common interface:
class Stage(Protocol):
    name: str
    network: bool
    def run(self, photo: Photo, board: CandidateBoard) -> list[Evidence]: ...
11. Local models and licenses
Recommended stack (first choice per role)
Role
Recommended model
License
Notes
Clue extraction, judgment explanation
Qwen2.5-VL-7B-Instruct
Apache-2.0
Structured clues and object locations
Sign OCR
PaddleOCR PP-OCRv5 Korean model
Apache-2.0
~13 MB, fast on CPU. More deterministic than VLM OCR, no hallucination
Object detection/crop
OWLv2 or GroundingDINO
Apache-2.0
Text-prompt detection of signs, signposts, manholes. YOLO family also usable for research
Candidate region generation
GeoCLIP
MIT
~890 MB backbone, Korea gallery replacement
Field of view / tilt
GeoCalib
Code Apache-2.0, weights CC-BY
Prerequisite for skyline/shadow geometry
Depth estimation
Depth Anything V2 Large
CC-BY-NC
Distance-ratio estimation. Research use allows Base/Large; Large for accuracy
Reference photo comparison
MegaLoc / CosPlace
MIT
Embeddings for roadview/satellite comparison. MegaLoc is 8448-dim; CosPlace ResNet18+512-dim is lighter
Skyline detection
Crestline
CC BY-SA
Usable for research
Judgment and recommendation explanation are handled by the VLM; there is no separate LLM. Execution defaults to Ollama/llama.cpp GGUF quantization, with auto-stage tools run directly on ONNX/PyTorch.
Hardware baseline is the development PC (~8.8 GB VRAM, 16 GB RAM). The full stack fits, but models run sequentially, not resident at once. With no time constraint, Q8 quantization and CPU offload are allowed. Weights load from disk only when needed.
As a research project, non-commercial and research-license models are acceptable. StreetCLIP (CC-BY-NC) can assist candidate generation, and PeakNav (GPL v3) can serve as a skyline-matching component. PIGEON is excluded because its weights are not public. If the code is ever publicly distributed, source-disclosure obligations for GPL/AGPL components must be reviewed again.
geo-sleuth scripts are MIT, so terrain.py and sun.py components can be excerpted. Some data tables are CC BY-SA; OSM is ODbL.
12. MVP roadmap
MVP-1: EXIF + GeoCLIP (Korea gallery) + candidate board + tool card UI + result output. Verify one photo runs through the auto stage end to end
MVP-2: OCR + POI search (OSM Overpass first, Kakao Local API if needed), facility ID pattern matching, confirm-stage adapters
MVP-2.5: Validate external-service paths, add confirm-stage manual reverse-image search, and gate local VLM clue extraction on first-pass results
MVP-3: Crosswalk/node-link DBs and specification filter, user inference input UI (photo marking, review-style input)
MVP-4: Skyline matching + shadow verification + satellite/roadview comparison, full confidence calibration

MVP-2.5 plan
Goal: Add useful location clues after MVP-2 without running expensive VLM analysis unconditionally. Reverse-image search is a user-approved manual web workflow, not an automated search API.

Before implementation, verify that users can submit a photo to Google Lens and Yandex Images and bring result URLs/descriptions back to ATLAS. Select one primary and one fallback. If neither workflow is usable, do not build a purported automatic integration; support pasted result URLs/descriptions only or defer the feature. Verify Kakao Local API key issuance, quotas, and result-retention terms; check Naver Local availability and terms; demote OSM Overpass to a fallback. Also record roadview API and image-comparison permissions, satellite-tile caching/reuse terms, and the full crosswalk-data retrieval/application process. Record provider, check date, limitations, and fallback in `docs/DATA.md`; do not cache or redistribute data with unclear permission.

Implementation order:
1. Immediately after MVP-2, run an initial diagnostic on 20 photos with known coordinates. Report median error, the share of answers within a stated radius, and failure types. This is a smoke/diagnostic sample, not enough to claim calibrated percentages or per-scene performance.
2. Add evidence provenance fields: `source_group`, `tool`, `run_id`, `tool_version`, `attachments`, and `raw_output_ref`.
3. Run `clue_extract` locally after lightweight EXIF, file-metadata, and GeoCLIP analysis only when GPS is absent, candidates remain widely split, or a clue can unlock a relevant next tool. Map night/sky clues to night tools and sign clues to OCR/POI. Load models sequentially and preserve progress and failure reasons.
4. After explicit approval, `reverse_image` opens the selected provider in a browser. The approval UI identifies the outbound image and destination; the user chooses the original or a crop, then pastes result URLs/descriptions. The VLM structures pasted results while preserving their raw text and source. No automated login, unofficial API, or unauthorized result scraping is in scope.
5. Use MapLibre GL. Treat online tiles as a separate approval item, disclose that the viewed candidate region is sent to the tile provider, and cache only where provider terms permit. Keep offline PMTiles as an optional data pack.

Exit criteria: a selected reverse-image workflow can register pasted results as source-linked evidence without implying API automation; clue flags conditionally recommend follow-up tools and avoid unnecessary VLM/night runs; no network request occurs before approval and each tool declares what it sends; diagnostic and provider/terms findings are recorded with unsupported paths visible.

Out of scope: purchasing/automating a paid reverse-image API, full score/confidence calibration, roadview/satellite matching, and nationwide crosswalk DB construction. Full calibration and larger evaluation remain in MVP-4.

For every confirm-stage tool, `Review and run` inserts the prepared command into the terminal and waits for the user to press Enter. It never executes immediately. OCR/POI, facility lookup, reverse-image provider opening, and pasted reverse-image results all use the same review-and-terminal-execution rule.