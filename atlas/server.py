from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .pipeline import run_auto_stages

app = FastAPI(title="ATLAS Local Core")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze")
def analyze(photo_path: str):
    return run_auto_stages(photo_path)
