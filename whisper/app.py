import os
import tempfile
from fastapi import FastAPI, UploadFile, File
from faster_whisper import WhisperModel

app = FastAPI()
model = WhisperModel("base", device="cpu", compute_type="int8")

@app.get("/health")
def health():
    return {"ready": True}

@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    suffix = os.path.splitext(audio.filename or "audio.webm")[1] or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await audio.read())
        tmp_path = tmp.name
    try:
        segments, _ = model.transcribe(tmp_path, beam_size=1, language="en")
        text = " ".join(seg.text.strip() for seg in segments).strip()
        return {"text": text}
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
