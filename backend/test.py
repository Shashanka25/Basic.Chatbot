import os
from dotenv import load_dotenv
load_dotenv("../.env")

import asyncio
from gemini_client import GeminiClient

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
