import json
import os
from contextlib import asynccontextmanager
from urllib.parse import urlparse

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from gemini_client import GeminiClient
from tts import TTSClient
from memory import MemoryManager

# Load .env from the parent directory (scrap/.env)
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("========================================")
    print("  JARVIS Voice AI Backend - Ready")
    print("  WebSocket: ws://localhost:8000/ws")
    print("========================================")
    yield


app = FastAPI(title="JARVIS Voice AI", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

gemini = GeminiClient()
tts = TTSClient()
memory = MemoryManager()


async def send(ws: WebSocket, payload: dict):
    """Helper to send JSON safely."""
    try:
        await ws.send_text(json.dumps(payload))
    except Exception:
        pass


async def answer(websocket: WebSocket, user_text: str):
    """Answer one message: think, use tools, reply, then speak."""
    print(f"[USER] {user_text}")

    # Tell frontend we're thinking
    await send(websocket, {"type": "status", "state": "thinking"})

    # Read the history first: the new message is sent to Gemini on its own.
    history = memory.get_recent_messages(20)
    response_text = ""

    # Stream events from Gemini
    async for event in gemini.get_response(user_text, history):
        if event["type"] == "tool_use":
            await send(websocket, {
                "type": "tool_use",
                "tool": event["tool"],
                "query": event.get("query", ""),
            })
        elif event["type"] == "done":
            response_text = event["full_text"]

    print(f"[JARVIS] {response_text}")
    memory.add_message("user", user_text)
    memory.add_message("assistant", response_text)

    # Send the text response first (so UI can show it immediately)
    await send(websocket, {"type": "response", "text": response_text})

    # Tell frontend we're about to speak
    await send(websocket, {"type": "status", "state": "speaking"})

    # Try ElevenLabs TTS
    audio_b64 = await tts.synthesize(response_text)
    if audio_b64:
        await send(websocket, {
            "type": "audio",
            "data": audio_b64,
            "format": "mp3",
        })
    else:
        # Signal browser to use its own TTS
        await send(websocket, {
            "type": "tts_browser",
            "text": response_text,
        })


def is_local(origin: str | None) -> bool:
    """True for the app's own page. Browsers let any website open a socket
    to localhost, and this one can read and delete notes."""
    return origin is None or urlparse(origin).hostname in ("localhost", "127.0.0.1", "::1")


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    if not is_local(websocket.headers.get("origin")):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    client_id = id(websocket)
    print(f"[WS] Client connected #{client_id}")

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await send(websocket, {"type": "error", "message": "Invalid JSON"})
                continue

            msg_type = msg.get("type")

            # ── Ping / Pong ────────────────────────────────────────────
            if msg_type == "ping":
                await send(websocket, {"type": "pong"})
                continue

            # ── Clear conversation history ──────────────────────────────
            if msg_type == "clear_history":
                memory.clear_history()
                await send(websocket, {"type": "status", "state": "idle", "info": "History cleared"})
                continue

            # ── User voice/text message ────────────────────────────────
            if msg_type == "message":
                user_text = msg.get("text", "").strip()
                if not user_text:
                    continue

                try:
                    await answer(websocket, user_text)
                except Exception as e:
                    # One failed answer must not end the whole conversation.
                    print(f"[JARVIS] Error: {e}")
                    await send(websocket, {"type": "error", "message": f"Something went wrong: {e}"})

    except WebSocketDisconnect:
        print(f"[WS] Client disconnected #{client_id}")
    except Exception as e:
        print(f"[WS] Error: {e}")
        await send(websocket, {"type": "error", "message": str(e)})


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
