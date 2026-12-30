from datetime import datetime
from urllib.parse import quote

import httpx


def get_datetime() -> str:
    """Return current date and time."""
    now = datetime.now()
    return now.strftime("Today is %A, %B %d, %Y. The current time is %I:%M %p.")


def get_weather(location: str) -> str:
    """Fetch current weather from wttr.in (no API key required)."""
    try:
        url = f"https://wttr.in/{quote(location, safe='')}?format=3"
        with httpx.Client(timeout=10) as client:
            resp = client.get(url, headers={"User-Agent": "JARVIS/1.0"})
            if resp.status_code == 200:
                return resp.text.strip()
            return f"Could not fetch weather for '{location}' (status {resp.status_code})"
    except Exception as e:
        return f"Weather unavailable: {str(e)}"
