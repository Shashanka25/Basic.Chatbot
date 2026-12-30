import type { AppState } from "./websocket-client";

const STATE_LABELS: Record<AppState, string> = {
  idle:      "JARVIS · Standby",
  listening: "Listening...",
  thinking:  "Thinking...",
  speaking:  "Speaking...",
};

const TOOL_ICONS: Record<string, string> = {
  web_search:   "🔍",
  fetch_page:   "🌐",
  create_note:  "📝",
  search_notes: "🗒️",
  list_notes:   "📋",
  delete_note:  "🗑️",
  get_datetime: "🕐",
  get_weather:  "🌤️",
};

export class UIManager {
  private statusEl:     HTMLElement;
  private statusDot:    HTMLElement;
  private transcriptEl: HTMLElement;
  private toolBannerEl: HTMLElement;
  private toolTimer:    ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.statusEl     = document.getElementById("status-label")!;
    this.statusDot    = document.getElementById("status-dot")!;
    this.transcriptEl = document.getElementById("transcript")!;
    this.toolBannerEl = document.getElementById("tool-banner")!;
  }

  setState(state: AppState): void {
    this.statusEl.textContent  = STATE_LABELS[state];
    this.statusDot.className   = `dot dot--${state}`;
    document.body.dataset["state"] = state;
  }

  addMessage(role: "user" | "assistant", text: string): void {
    const wrap = document.createElement("div");
    wrap.className = `message message--${role}`;

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = text;

    const time = document.createElement("span");
    time.className = "msg-time";
    time.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    wrap.appendChild(bubble);
    wrap.appendChild(time);
    this.transcriptEl.appendChild(wrap);

    // Animate in
    requestAnimationFrame(() => {
      wrap.classList.add("visible");
      this.transcriptEl.scrollTop = this.transcriptEl.scrollHeight;
    });
  }

  showToolUse(tool: string, query: string): void {
    const icon = TOOL_ICONS[tool] ?? "⚙️";
    const label = tool.replace(/_/g, " ");
    const name = document.createElement("strong");
    name.textContent = label;
    this.toolBannerEl.replaceChildren(`${icon} `, name);
    if (query) {
      const detail = document.createElement("em");
      detail.textContent = query;
      this.toolBannerEl.append(": ", detail);
    }
    this.toolBannerEl.classList.add("visible");

    if (this.toolTimer) clearTimeout(this.toolTimer);
    this.toolTimer = setTimeout(() => {
      this.toolBannerEl.classList.remove("visible");
    }, 4000);
  }

  showError(message: string): void {
    this.addMessage("assistant", `⚠️ ${message}`);
  }

  setConnected(connected: boolean): void {
    const dot = document.getElementById("conn-dot");
    if (dot) {
      dot.className = connected ? "conn-dot conn-dot--online" : "conn-dot conn-dot--offline";
      dot.title = connected ? "Backend connected" : "Backend disconnected — retrying…";
    }
  }
}
