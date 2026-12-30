# JARVIS — Voice AI Assistant

A voice-first AI assistant inspired by the JARVIS architecture. Speak to Gemini, get spoken answers, take notes, search the web, and check the weather — all hands-free.

## Architecture

```
Browser Mic → Web Speech API → WebSocket → FastAPI (Python)
     ↕                                           ↓
Three.js Orb                               Gemini 3.8 Flash
     ↕                                           ↓
Browser Speaker ← WebSocket ← ElevenLabs TTS / Browser TTS
```

## Tech Stack

| Layer | Tech |
|-------|------|
| Backend | Python, FastAPI, SQLite FTS5 |
| AI | Gemini 3.8 Flash |
| TTS | ElevenLabs (optional) / Browser SpeechSynthesis |
| Frontend | Vite, TypeScript, Three.js |
| Communication | WebSocket (JSON + base64 audio) |

## Quick Start

### 1. Prerequisites

- Python 3.10+
- Node.js 20.19+

### 2. Clone & configure

**Mac/Linux:**
```bash
cp .env.example .env
```

**Windows:**
```powershell
Copy-Item .env.example .env
```

Open `.env` and paste your Gemini API key:
```env
GEMINI_API_KEY=AIzaSy...
```

Optionally add ElevenLabs for a premium British voice:
```env
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_ID=onwK4e9ZLuTAKqWW03F9
```

### 3. Install Python dependencies

**Mac/Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**Windows:**
```powershell
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
```

### 4. Install Node dependencies

```bash
cd frontend
npm install
cd ..
```

### 5. Run

**Mac/Linux:**
```bash
./start.sh
```

**Windows:**
```powershell
.\start.ps1
```

Or manually in two terminals:

**Terminal 1 — Backend:**
```bash
cd backend
../.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```

Then open http://localhost:5173

## Usage

| Action | How |
|--------|-----|
| Talk to JARVIS | Click 🎤 or press **Space** |
| Type a message | Use the text input + Enter |
| Clear history | Click 🗑 in the panel header |

## What JARVIS can do

- **Web search** — "Search for the latest AI news"
- **Weather** — "What's the weather in London?"
- **Date / Time** — "What time is it?"
- **Notes** — "Save a note: buy milk"
- **Read notes** — "What notes do I have?"
- **Browse** — "Fetch the content of example.com"
- **Chat** — General conversation, questions, planning

## Orb States

| State | Color | Trigger |
|-------|-------|---------|
| Idle | Deep purple | Waiting |
| Listening | Cyan | Mic active |
| Thinking | Amber | Gemini processing |
| Speaking | Electric blue | TTS playing |

## File Structure

```
jarvis/
├── backend/
│   ├── main.py           # FastAPI WebSocket server
│   ├── gemini_client.py  # Gemini 3.8 Flash + tool use
│   ├── tts.py            # ElevenLabs / fallback TTS
│   ├── memory.py         # SQLite conversation memory
│   └── tools/
│       ├── web_search.py # DuckDuckGo search
│       ├── notes.py      # SQLite notes CRUD
│       └── system.py     # Date, time, weather
├── frontend/
│   ├── index.html        # App shell
│   └── src/
│       ├── main.ts       # App entry point
│       ├── orb.ts        # Three.js particle orb
│       ├── speech.ts     # Web Speech API
│       ├── audio.ts      # Audio playback + analysis
│       ├── ui.ts         # UI state management
│       └── websocket-client.ts
├── .env.example
├── requirements.txt
├── start.sh              # Start script for Mac/Linux
├── start.ps1             # Start script for Windows
└── README.md
```
