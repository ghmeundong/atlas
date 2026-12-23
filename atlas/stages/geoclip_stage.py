"""한국 격자 갤러리로 사진 위치 후보를 생성한다."""

from __future__ import annotations

from typing import Any

from ..config import (
	GEOCLIP_GLOBAL_RADIUS_M,
	GEOCLIP_KOREA_RADIUS_M,
	GEOCLIP_TOP_K,
	GEOCLIP_WEIGHT,
)
from ..evidence import Evidence


_model: Any | None = None

# A coarse peninsula outline removes most ocean cells without an external GIS dataset.
_KOREA_OUTLINE = (
	(34.1, 126.2), (34.5, 126.0), (34.9, 126.2), (35.3, 126.3),
	(35.6, 126.5), (35.9, 126.7), (36.2, 126.5), (36.5, 126.6),
	(36.8, 126.7), (37.1, 126.8), (37.4, 126.8), (37.7, 126.7),
	(38.0, 126.9), (38.2, 127.3), (38.2, 128.1), (38.3, 128.5),
	(38.1, 128.9), (37.8, 129.2), (37.4, 129.4), (37.0, 129.4),
	(36.6, 129.5), (36.2, 129.5), (35.8, 129.5), (35.4, 129.4),
	(35.0, 129.3), (34.7, 129.2), (34.4, 129.4), (34.1, 129.0),
	(33.9, 128.5), (34.0, 128.1), (34.3, 127.8), (34.2, 127.4),
	(34.3, 127.1), (34.1, 126.8),
)
_KOREA_ISLANDS = (
	((33.15, 126.15), (33.48, 126.08), (33.56, 126.48), (33.52, 126.78),
	 (33.38, 126.96), (33.16, 126.83)),
	((37.46, 130.82), (37.57, 130.82), (37.57, 130.94), (37.46, 130.94)),
)


def _is_inside_korea(latitude: float, longitude: float) -> bool:
	for outline in (_KOREA_OUTLINE, *_KOREA_ISLANDS):
		inside = False
		previous_latitude, previous_longitude = outline[-1]
		for current_latitude, current_longitude in outline:
			crosses = (current_latitude > latitude) != (previous_latitude > latitude)
			if crosses:
				crossing_longitude = (
					(previous_longitude - current_longitude)
					* (latitude - current_latitude)
					/ (previous_latitude - current_latitude)
					+ current_longitude
				)
				if longitude < crossing_longitude:
					inside = not inside
			previous_latitude, previous_longitude = current_latitude, current_longitude
		if inside:
			return True
	return False


def build_korea_gallery() -> list[tuple[float, float]]:
	"""Build an approximately 1.7 km mainland grid for the Korean peninsula."""
	lat_steps = range(33_150, 38_301, 15)
	lon_steps = range(126_000, 131_001, 20)
	return [
		(latitude / 1000, longitude / 1000)
		for latitude in lat_steps
		for longitude in lon_steps
		if _is_inside_korea(latitude / 1000, longitude / 1000)
	]


def _prepare_torch_compat(torch_module: Any) -> None:
	jit_module = getattr(torch_module, "jit", None)
	if jit_module is None:
		raise RuntimeError("Installed PyTorch does not expose torch.jit.")
	if hasattr(jit_module, "script"):
		return

	script_module = getattr(jit_module, "_script", None)
	script = getattr(script_module, "script", None)
	if not callable(script):
		raise RuntimeError("Installed PyTorch does not provide the TorchScript API required by GeoCLIP.")
	setattr(jit_module, "script", script)


def _load_model() -> Any:
	global _model
	if _model is None:
		try:
			import torch
			_prepare_torch_compat(torch)
			from geoclip import GeoCLIP
		except ImportError as error:
			raise RuntimeError(
				"GeoCLIP is not installed. Install the GeoCLIP package and its PyTorch dependencies."
			) from error

		_model = GeoCLIP()
		_model._atlas_global_gallery = _model.gps_gallery
		_model.eval()
	return _model


def _set_korea_gallery(model: Any) -> None:
	import torch

	model.gps_gallery = torch.tensor(build_korea_gallery(), dtype=torch.float32)


def run_geoclip_stage(photo_path: str) -> list[Evidence]:
	"""Run global localization first, then refine only Korean top predictions."""
	model = _load_model()
	global_gallery = getattr(model, "_atlas_global_gallery", None)
	if global_gallery is not None:
		model.gps_gallery = global_gallery
	coordinates, probabilities = model.predict(photo_path, top_k=GEOCLIP_TOP_K)
	coordinate_rows = coordinates.detach().cpu().tolist()
	probability_values = probabilities.detach().cpu().flatten().tolist()

	is_korean_top_prediction = bool(coordinate_rows) and _is_inside_korea(
		float(coordinate_rows[0][0]), float(coordinate_rows[0][1])
	)
	if is_korean_top_prediction:
		_set_korea_gallery(model)
		coordinates, probabilities = model.predict(photo_path, top_k=GEOCLIP_TOP_K)
		coordinate_rows = coordinates.detach().cpu().tolist()
		probability_values = probabilities.detach().cpu().flatten().tolist()
		radius_m = GEOCLIP_KOREA_RADIUS_M
		gallery_label = "Korean gallery"
	else:
		radius_m = GEOCLIP_GLOBAL_RADIUS_M
		gallery_label = "global gallery; Korean refinement skipped"

	return [
		Evidence(
			stage="geoclip",
			lat=float(coordinate[0]),
			lon=float(coordinate[1]),
			radius_m=radius_m,
			weight=GEOCLIP_WEIGHT * float(probability),
			detail=f"GeoCLIP {gallery_label} rank {rank} (gallery probability {probability:.4f})",
			source_group="local-first-pass",
			tool="geoclip",
			tool_version="geoclip-v1",
		)
		for rank, (coordinate, probability) in enumerate(
			zip(coordinate_rows, probability_values, strict=True),
			start=1,
		)
	]
