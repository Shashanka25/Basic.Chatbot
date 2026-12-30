export type AppState = "idle" | "listening" | "thinking" | "speaking";

type EventMap = {
  status: (state: AppState, info?: string) => void;
  response: (text: string) => void;
  audio: (data: string, format: string) => void;
  tts_browser: (text: string) => void;
  tool_use: (tool: string, query: string) => void;
  error: (message: string) => void;
  connected: () => void;
  disconnected: () => void;
};

export class WebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private handlers: Partial<{ [K in keyof EventMap]: EventMap[K][] }> = {};
  private reconnectDelay = 1000;
  private maxDelay = 16000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string) {
    this.url = url;
  }

  on<K extends keyof EventMap>(event: K, handler: EventMap[K]): void {
    if (!this.handlers[event]) this.handlers[event] = [];
    (this.handlers[event] as EventMap[K][]).push(handler);
  }

  private emit<K extends keyof EventMap>(event: K, ...args: Parameters<EventMap[K]>): void {
    (this.handlers[event] as ((...a: Parameters<EventMap[K]>) => void)[] | undefined)?.forEach(
      (h) => h(...args)
    );
  }

  connect(): void {
    if (this.ws?.readyState === WebSocket.OPEN) return;
    console.log("[WS] Connecting to", this.url);
    this.ws = new WebSocket(this.url);

    this.ws.onopen = () => {
      console.log("[WS] Connected");
      this.reconnectDelay = 1000;
      this.emit("connected");
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string);
        switch (msg.type) {
          case "status":
            this.emit("status", msg.state as AppState, msg.info);
            break;
          case "response":
            this.emit("response", msg.text as string);
            break;
          case "audio":
            this.emit("audio", msg.data as string, msg.format as string);
            break;
          case "tts_browser":
            this.emit("tts_browser", msg.text as string);
            break;
          case "tool_use":
            this.emit("tool_use", msg.tool as string, msg.query as string);
            break;
          case "error":
            this.emit("error", msg.message as string);
            break;
          case "pong":
            break;
          default:
            console.warn("[WS] Unknown message type:", msg.type);
        }
      } catch (e) {
        console.error("[WS] Parse error:", e);
      }
    };

    this.ws.onclose = () => {
      console.log("[WS] Disconnected — reconnecting in", this.reconnectDelay, "ms");
      this.emit("disconnected");
      this.scheduleReconnect();
    };

    this.ws.onerror = (err) => {
      console.error("[WS] Error:", err);
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, this.maxDelay);
      this.connect();
    }, this.reconnectDelay);
  }

  /** Returns false when there is no connection and the message was not sent. */
  send(payload: object): boolean {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}
