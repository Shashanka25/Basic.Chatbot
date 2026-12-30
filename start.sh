#!/usr/bin/env bash

echo ""
echo "  ██╗ █████╗ ██████╗ ██╗   ██╗██╗███████╗"
echo "     ██╔══██╗██╔══██╗██║   ██║██║██╔════╝"
echo "     ███████║██████╔╝██║   ██║██║███████╗"
echo "     ██╔══██║██╔══██╗╚██╗ ██╔╝██║╚════██║"
echo "     ██║  ██║██║  ██║ ╚████╔╝ ██║███████║"
echo "     ╚═╝  ╚═╝╚═╝  ╚═╝  ╚═══╝  ╚═╝╚══════╝"
echo "  Voice AI Assistant"
echo ""

# Get script directory
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
cd "$DIR"

# Check for .env
if [ ! -f .env ]; then
    echo "  [SETUP] No .env file found."
    echo "  Copying .env.example -> .env"
    cp .env.example .env
    echo "  ⚠  Open .env and set your API keys, then re-run this script."
    echo ""
    exit 1
fi

echo "  [1/2] Starting Python backend..."
cd "$DIR/backend"
if [ -d "../.venv" ]; then
    ../.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload &
else
    python3 -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload &
fi
BACKEND_PID=$!

sleep 2

echo "  [2/2] Starting Vite frontend..."
cd "$DIR/frontend"
npm run dev &
FRONTEND_PID=$!

sleep 3

echo ""
echo "  ✓ JARVIS is starting!"
echo "  -> Frontend:  http://localhost:5173"
echo "  -> Backend:   http://localhost:8000"
echo ""

# Try to open the browser automatically
if which open >/dev/null; then
    open http://localhost:5173
elif which xdg-open >/dev/null; then
    xdg-open http://localhost:5173
fi

# Keep the script running and catch exit signals to kill background tasks
trap "kill $BACKEND_PID $FRONTEND_PID; exit" SIGINT SIGTERM

wait
