import asyncio
import websockets
import json

async def main():
    async with websockets.connect('ws://localhost:8000/ws') as ws:
        await ws.send(json.dumps({'type': 'message', 'text': 'what is the weather in london'}))
        print("Sent!")
        try:
            for _ in range(5):
                msg = await ws.recv()
                print(msg)
                data = json.loads(msg)
                if data.get('type') == 'error':
                    break
        except Exception as e:
            print("WS Error:", e)

asyncio.run(main())
