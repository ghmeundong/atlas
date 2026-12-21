"""Map POI and public-data API adapters."""

from __future__ import annotations

import json
from urllib.parse import urlencode
from urllib.request import Request, urlopen


OVERPASS_URL = "https://overpass-api.de/api/interpreter"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"


def search_poi_overpass(query: str, lat: float, lon: float, radius_m: float = 5000) -> list[dict]:
    """Search named nodes/ways around a candidate using the public OSM Overpass API."""
    escaped = (query or "").replace("\\", "\\\\").replace('"', '\\"')
    if not escaped:
        return []

    overpass_query = f'''
[out:json][timeout:25];
(
  nwr["name"~"{escaped}",i](around:{int(radius_m)},{lat},{lon});
);
out center 30;
'''
    request = Request(
        OVERPASS_URL,
        data=urlencode({"data": overpass_query}).encode("utf-8"),
        headers={"User-Agent": "ATLAS-Research/0.1", "Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode("utf-8"))

    matches = []
    for element in payload.get("elements", []):
        element_lat = element.get("lat")
        element_lon = element.get("lon")
        if element_lat is None or element_lon is None:
            center = element.get("center") or {}
            element_lat = center.get("lat")
            element_lon = center.get("lon")
        if element_lat is None or element_lon is None:
            continue
        tags = element.get("tags") or {}
        matches.append({
            "name": tags.get("name") or escaped,
            "lat": float(element_lat),
            "lon": float(element_lon),
            "osm_type": element.get("type"),
            "osm_id": element.get("id"),
            "tags": tags,
        })
    return matches


def search_facility_id_overpass(value: str, lat: float, lon: float, radius_m: float = 5000) -> list[dict]:
    """Search exact OSM reference tags near a candidate location."""
    value = (value or "").strip()
    if not value:
        return []

    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    overpass_query = f'''
[out:json][timeout:25];
(
  nwr["ref"="{escaped}"](around:{int(radius_m)},{lat},{lon});
  nwr["local_ref"="{escaped}"](around:{int(radius_m)},{lat},{lon});
);
out center 30;
'''
    request = Request(
        OVERPASS_URL,
        data=urlencode({"data": overpass_query}).encode("utf-8"),
        headers={"User-Agent": "ATLAS-Research/0.1", "Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode("utf-8"))

    matches = []
    for element in payload.get("elements", []):
        element_lat = element.get("lat")
        element_lon = element.get("lon")
        if element_lat is None or element_lon is None:
            center = element.get("center") or {}
            element_lat = center.get("lat")
            element_lon = center.get("lon")
        if element_lat is None or element_lon is None:
            continue
        tags = element.get("tags") or {}
        matches.append({
            "name": tags.get("name") or tags.get("ref") or tags.get("local_ref") or value,
            "lat": float(element_lat),
            "lon": float(element_lon),
            "osm_type": element.get("type"),
            "osm_id": element.get("id"),
            "tags": tags,
        })
    return matches


def search_address_nominatim(query: str, lat: float, lon: float, radius_m: float = 5000) -> list[dict]:
    """Search text as an address/place with Nominatim and bias it to a candidate."""
    params = urlencode({
        "q": query,
        "format": "jsonv2",
        "limit": "10",
        "lat": lat,
        "lon": lon,
        "bounded": "0",
    })
    request = Request(
        f"{NOMINATIM_URL}?{params}",
        headers={"User-Agent": "ATLAS-Research/0.1"},
    )
    with urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode("utf-8"))

    matches = []
    for item in payload:
        matches.append({
            "name": item.get("display_name") or query,
            "lat": float(item["lat"]),
            "lon": float(item["lon"]),
            "osm_type": item.get("type"),
            "osm_id": item.get("osm_id"),
            "tags": {"category": item.get("category"), "type": item.get("type")},
        })
    return matches
