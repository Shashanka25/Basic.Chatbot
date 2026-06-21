import asyncio
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'backend'))

from backend.gemini_client import GeminiClient

async def main():
    client = GeminiClient()
    try:
        async for e in client.get_response('what is the weather in london', []):
            print(e)
    except Exception as e:
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(main())
