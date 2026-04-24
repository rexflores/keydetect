# KeyDetect — Audio Analysis Web App

Detect the musical key, BPM, time signature, spectral features, and more from any uploaded audio file.

---

## Stack

| Layer | Tech |
|---|---|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS v4 |
| Backend | Python 3.11 + FastAPI + Librosa |
| Audio | Librosa (Krumhansl-Schmuckler key detection, beat tracking) |

## Features

- **Musical Key** — Root note + Major/Minor with Camelot Wheel notation
- **BPM / Tempo** — Beat tracking with confidence score
- **Time Signature** — 3/4 / 4/4 estimate
- **Duration** — Formatted mm:ss
- **Loudness** — RMS + dBFS
- **Spectral Centroid & Rolloff** — Brightness indicators
- **Zero-Crossing Rate** — Noisiness measure
- **Chroma Bar Chart** — Visual energy per pitch class
- **Waveform Player** — Interactive audio playback via WaveSurfer.js
- **Rate limiting** — 10 analyses/min per IP
- **Security** — File type & size validation, temp file cleanup, no persistent storage

## Supported Formats

MP3 · WAV · FLAC · AAC · OGG · M4A · AIFF · WMA (max 50 MB)

---

## Running Locally

### Backend

```bash
cd backend
# Install (once)
pip install -r requirements.txt

# Start
python -m uvicorn main:app --host 127.0.0.1 --port 8001 --reload
```

YouTube URL analysis requires FFmpeg available on your system PATH.

- Windows (winget): `winget install Gyan.FFmpeg`
- macOS (Homebrew): `brew install ffmpeg`
- Ubuntu/Debian: `sudo apt update && sudo apt install -y ffmpeg`

API docs: http://127.0.0.1:8000/docs

### Frontend

```bash
cd frontend
npm install      # first time
npm run dev
```

Dev proxy target can be overridden with `VITE_BACKEND_URL` (defaults to `http://127.0.0.1:8001`).

App: http://localhost:5173

---

## Project Structure

```
keydetect/
├── backend/
│   ├── main.py          # FastAPI app (CORS, rate limiting, routes)
│   ├── analyzer.py      # Audio analysis engine
│   ├── requirements.txt
│   └── .env             # Config (file size limits, CORS origins)
└── frontend/
    └── src/
        ├── App.tsx
        ├── api.ts               # XHR client with upload progress
        ├── types.ts
        ├── lib/utils.ts
        └── components/
            ├── UploadZone.tsx
            ├── AnalysisProgress.tsx
            ├── ResultsPanel.tsx
            ├── StatCard.tsx
            ├── ChromaChart.tsx
            └── WaveformPlayer.tsx
```
