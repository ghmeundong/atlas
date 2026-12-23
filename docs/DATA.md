# ATLAS external data and service validation

## Status date
2026-12-22

## MVP-2.5 reverse-image workflow

- Primary: Google Lens — user-mediated browser workflow. ATLAS does not call an API or automate login/result scraping.
- Fallback: Yandex Images — user-mediated browser workflow. Selection and availability must be checked by the user.
- Defer: paid reverse-image APIs and unofficial endpoints. Unsupported providers must not be presented as integrated API services.
- User flow: explicit approval, disclose original-photo or crop transmission, open the selected provider, paste result URL(s) and description, optionally include coordinates.
- Storage: preserve raw pasted text and source URLs in evidence `raw_output_ref`/`attachments`; do not cache or redistribute provider pages unless their terms permit it.

## POI providers

- OSM Overpass and Nominatim are the existing MVP-2 fallback paths. Provider quotas and acceptable-use rules must be checked before production use.
- Kakao Local: key issuance, API limits, and result-retention terms are not yet verified for MVP-2.5; do not enable automatically until documented.
- Naver Local: availability and terms are not yet verified; no integration is enabled.

## Deferred map and infrastructure providers

- Roadview API and image-comparison permissions: not verified; not implemented in MVP-2.5.
- Satellite tiles: not implemented. Candidate-region disclosure and caching/reuse terms require explicit approval and provider validation in MVP-4.
- Nationwide crosswalk standard data: retrieval/application process not verified; not implemented in MVP-2.5.
- PMTiles: optional offline data-pack support only; no provider data is bundled or redistributed by default.

## Local Qwen2.5-VL clue extraction

- The `clue_extract` stage remains gated by first-pass GPS/candidate state.
- Set `ATLAS_ENABLE_VLM=1` to enable an optional local Ollama request.
- Configure `OLLAMA_HOST` and `OLLAMA_VLM_MODEL`; default model is `qwen2.5vl:7b`.
- Sequential model loading is not orchestrated beyond the tool call. If Ollama is missing or the model fails, the stage reports the failure and uses the conservative OCR/text heuristic fallback.

## 20-photo diagnostic runner

- Run `.venv\Scripts\python.exe scripts\run_mvp25_diagnostic.py <manifest.json>`.
- The manifest is a JSON list containing `photo`, `lat`, and `lon` fields.
- The script reports median error, share within 1 km, successful results, and failure types.
- No diagnostic dataset is bundled until photo provenance and coordinate licenses are verified. The output is diagnostic only and must not be presented as calibrated accuracy.

## 20-photo diagnostic

MVP-2.5 requires a diagnostic run with known coordinates immediately after MVP-2. It should record median error, share within a stated radius, and failure types. This is a smoke/diagnostic sample, not a calibration set. No initial sample is bundled in this repository until its provenance and licenses are verified.
