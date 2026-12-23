from pathlib import Path
from uuid import uuid4
import webbrowser

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .pipeline import run_auto_stages, run_confirm_stages

app = FastAPI(title="ATLAS Local Core")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "data" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class ReverseImageOpenRequest(BaseModel):
    provider: str
    outbound_image: str = "original"
    privacy_approved: bool = False


class ConfirmToolRequest(BaseModel):
    saved_name: str
    text: str = ""
    lat: float | None = None
    lon: float | None = None
    radius_m: float = 5000.0
    privacy_approved: bool = False
    provider: str = ""
    result_urls: list[str] = Field(default_factory=list)
    result_text: str = ""
    result_lat: float | None = None
    result_lon: float | None = None
    outbound_image: str = "original"


def _uploaded_photo_path(saved_name: str) -> Path:
    if Path(saved_name).name != saved_name:
        raise HTTPException(status_code=400, detail="Invalid uploaded photo name")

    photo_path = UPLOAD_DIR / saved_name
    if not photo_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded photo was not found")
    return photo_path


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/upload")
async def upload_photo(photo: UploadFile = File(...)):
    if not photo.content_type or not photo.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image files can be uploaded")

    extension = Path(photo.filename or "photo").suffix.lower() or ".jpg"
    if extension not in {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}:
        raise HTTPException(status_code=400, detail="Unsupported image format")

    saved_name = f"{uuid4().hex}{extension}"
    saved_path = UPLOAD_DIR / saved_name

    try:
        content = await photo.read()
        saved_path.write_bytes(content)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Failed to save the uploaded photo") from error

    return {
        "filename": photo.filename,
        "savedName": saved_name,
        "path": str(saved_path),
        "size": len(content),
        "contentType": photo.content_type,
    }


@app.post("/analyze")
def analyze(saved_name: str):
    photo_path = _uploaded_photo_path(saved_name)
    return run_auto_stages(str(photo_path))


@app.post("/tools/reverse-image/open")
def open_reverse_image(request: ReverseImageOpenRequest):
    if not request.privacy_approved:
        raise HTTPException(status_code=409, detail="Reverse-image privacy approval is required")

    providers = {
        "Google Lens": "https://lens.google.com/",
        "Yandex Images": "https://yandex.com/images/",
    }
    url = providers.get(request.provider)
    if url is None:
        raise HTTPException(status_code=400, detail="Unsupported reverse-image provider")

    opened = webbrowser.open(url)
    if not opened:
        raise HTTPException(status_code=502, detail="Could not open the selected reverse-image provider")
    return {
        "provider": request.provider,
        "url": url,
        "outbound_image": request.outbound_image,
        "automated_upload": False,
    }


@app.post("/tools/{tool_id}/run")
def run_confirm_tool(tool_id: str, request: ConfirmToolRequest):
    if tool_id not in {"ocr_poi", "facility_id_lookup", "reverse_image"}:
        raise HTTPException(status_code=404, detail="Unknown confirm-stage tool")
    if not request.privacy_approved:
        raise HTTPException(status_code=409, detail="Privacy review approval is required before network search")

    photo_path = _uploaded_photo_path(request.saved_name)
    try:
        return run_confirm_stages(
            str(photo_path),
            tool_id,
            text=request.text,
            lat=request.lat,
            lon=request.lon,
            radius_m=request.radius_m,
            provider=request.provider,
            result_urls=request.result_urls,
            result_text=request.result_text,
            result_lat=request.result_lat,
            result_lon=request.result_lon,
            outbound_image=request.outbound_image,
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail=f"Confirm-stage search failed: {error}") from error


@app.get("/open-provider")
def open_provider(provider_url: str):
    webbrowser.open(provider_url)
    return {"status": "provider opened", "url": provider_url}
