import { Orb }             from "./orb";
import { SpeechManager }   from "./speech";
import { AudioManager }    from "./audio";
import { UIManager }       from "./ui";
import { WebSocketClient } from "./websocket-client";
import type { AppState }   from "./websocket-client";

// ── Initialise modules ────────────────────────────────────────────────────────
const orb     = new Orb("orb-canvas");
const speech  = new SpeechManager();
const audio   = new AudioManager();
const ui      = new UIManager();
const ws      = new WebSocketClient("/ws");   // Vite proxies /ws → localhost:8000

let appState: AppState = "idle";

function setState(state: AppState) {
  appState = state;
  orb.setState(state);
  ui.setState(state);
  updateMicButton();
}

// ── WebSocket events ──────────────────────────────────────────────────────────
ws.on("connected",    ()       => ui.setConnected(true));
ws.on("disconnected", ()       => { ui.setConnected(false); setState("idle"); });

ws.on("status",    (state)     => setState(state));
ws.on("response",  (text)      => ui.addMessage("assistant", text));
ws.on("tool_use",  (tool, q)   => ui.showToolUse(tool, q));
ws.on("error",     (msg)       => { ui.showError(msg); setState("idle"); });

ws.on("audio", async (data, fmt) => {
  try {
    await audio.ensureResumed();
    setState("speaking");
    await audio.playBase64(data, fmt);
  } catch (e) {
    console.error("[Audio] Playback failed:", e);
  } finally {
    setState("idle");
  }
});

ws.on("tts_browser", (text) => {
  if (!("speechSynthesis" in window)) { setState("idle"); return; }
  setState("speaking");

  const utter = new SpeechSynthesisUtterance(text);
  // Prefer a British English voice if available
  const voices = speechSynthesis.getVoices();
  const british = voices.find(
    (v) => v.lang === "en-GB" || v.name.toLowerCase().includes("british")
  );
  if (british) utter.voice = british;
  utter.rate  = 0.95;
  utter.pitch = 1.0;
  utter.onend = utter.onerror = () => setState("idle");
  speechSynthesis.cancel();
  speechSynthesis.speak(utter);
});

// ── Speech recognition events ─────────────────────────────────────────────────
function ask(text: string) {
  ui.addMessage("user", text);
  if (ws.send({ type: "message", text })) {
    setState("thinking");
  } else {
    ui.showError("Not connected to the backend. Start it, then try again.");
    setState("idle");
  }
}

speech.onResult = (text) => {
  ask(text);
  orb.setAudioLevel(0);
};

speech.onStateChange = (state) => {
  if (state === "listening") {
    setState("listening");
    audio.connectMic().catch(console.error);
  } else {
    audio.disconnectMic();
    if (appState === "listening") setState("idle");
  }
};

speech.onError = (msg) => {
  ui.showError(msg);
  setState("idle");
};

// ── Mic button ────────────────────────────────────────────────────────────────
const micBtn = document.getElementById("mic-btn") as HTMLButtonElement;

function updateMicButton() {
  micBtn.classList.toggle("active", appState === "listening");
  micBtn.title = appState === "listening" ? "Stop listening" : "Start listening (Space)";
}

micBtn.addEventListener("click", async () => {
  await audio.ensureResumed();
  speech.toggle();
});

// ── Keyboard shortcut: Space to toggle mic ────────────────────────────────────
document.addEventListener("keydown", async (e) => {
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    await audio.ensureResumed();
    speech.toggle();
  }
});

// ── Text input fallback ───────────────────────────────────────────────────────
const textInput = document.getElementById("text-input") as HTMLInputElement;
const sendBtn   = document.getElementById("send-btn")   as HTMLButtonElement;

function sendText() {
  const text = textInput.value.trim();
  if (!text) return;
  textInput.value = "";
  ask(text);
}

sendBtn.addEventListener("click", sendText);
textInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); }
});

// ── Clear history ─────────────────────────────────────────────────────────────
document.getElementById("clear-btn")?.addEventListener("click", () => {
  ws.send({ type: "clear_history" });
  document.getElementById("transcript")!.innerHTML = "";
});

// ── Animation loop ────────────────────────────────────────────────────────────
function animate() {
  requestAnimationFrame(animate);

  // Feed audio level to orb continuously
  if (appState === "listening" || appState === "speaking") {
    orb.setAudioLevel(audio.getAudioLevel());
  } else {
    orb.setAudioLevel(0);
  }

  orb.render();
}

// ── Start ─────────────────────────────────────────────────────────────────────
ws.connect();
animate();
setState("idle");

if (!speech.isSupported) {
  micBtn.disabled = true;
  micBtn.title    = "Voice not supported in this browser — use text input";
}

// Expose for debugging
(window as unknown as Record<string, unknown>).jarvis = { ws, speech, audio, orb };
