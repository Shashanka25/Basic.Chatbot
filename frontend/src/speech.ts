// Augment the global window to include Speech Recognition types
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  }
}

export type SpeechState = "idle" | "listening";

export class SpeechManager {
  private recognition: SpeechRecognitionInstance | null = null;
  private _isListening = false;

  onResult: (text: string) => void = () => {};
  onStateChange: (state: SpeechState) => void = () => {};
  onError: (msg: string) => void = () => {};

  constructor() {
    const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      console.warn("[Speech] Web Speech API not supported in this browser.");
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = false;
    this.recognition.interimResults = false;
    this.recognition.lang = "en-US";
    this.recognition.maxAlternatives = 1;

    this.recognition.onresult = (event: SpeechRecognitionEvent) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript.trim()) {
        this.onResult(transcript.trim());
      }
    };

    this.recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        this.onError(`Speech error: ${event.error}`);
      }
      this._isListening = false;
      this.onStateChange("idle");
    };

    this.recognition.onend = () => {
      this._isListening = false;
      this.onStateChange("idle");
    };
  }

  get isSupported(): boolean {
    return this.recognition !== null;
  }

  get isListening(): boolean {
    return this._isListening;
  }

  start(): void {
    if (!this.recognition || this._isListening) return;
    try {
      this.recognition.start();
      this._isListening = true;
      this.onStateChange("listening");
    } catch (e) {
      console.error("[Speech] Start error:", e);
    }
  }

  stop(): void {
    if (!this.recognition || !this._isListening) return;
    try {
      this.recognition.stop();
    } catch {
      // ignore
    }
    this._isListening = false;
    this.onStateChange("idle");
  }

  toggle(): void {
    this._isListening ? this.stop() : this.start();
  }
}
