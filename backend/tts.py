import os
import base64
import httpx
from typing import Optional


class TTSClient:
    def __init__(self):
        self.elevenlabs_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
        self.voice_id = os.getenv("ELEVENLABS_VOICE_ID", "onwK4e9ZLuTAKqWW03F9")

    @property
    def has_elevenlabs(self) -> bool:
        return bool(self.elevenlabs_key)

    async def synthesize(self, text: str) -> Optional[str]:
        """
        Returns base64-encoded MP3 string if ElevenLabs is configured,
        otherwise returns None (frontend will use browser TTS fallback).
        """
        if not self.has_elevenlabs:
            return None
        return await self._elevenlabs_tts(text)

    async def _elevenlabs_tts(self, text: str) -> Optional[str]:
        url = f"https://api.elevenlabs.io/v1/text-to-speech/{self.voice_id}"
        headers = {
            "xi-api-key": self.elevenlabs_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        }
        payload = {
            "text": text,
            "model_id": "eleven_turbo_v2",
            "voice_settings": {
                "stability": 0.5,
                "similarity_boost": 0.8,
                "style": 0.2,
                "use_speaker_boost": True,
            },
        }
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.post(url, json=payload, headers=headers)
                if resp.status_code == 200:
                    return base64.b64encode(resp.content).decode("utf-8")
                print(f"[TTS] ElevenLabs error {resp.status_code}: {resp.text[:200]}")
                return None
        except Exception as e:
            print(f"[TTS] Error: {e}")
            return None
