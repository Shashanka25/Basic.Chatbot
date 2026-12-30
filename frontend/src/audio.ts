export class AudioManager {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  private frequencyData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));

  private getContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;
      this.frequencyData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    return this.context;
  }

  async connectMic(): Promise<void> {
    const ctx = this.getContext();
    if (ctx.state === "suspended") await ctx.resume();
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.micSource = ctx.createMediaStreamSource(this.micStream);
      this.micSource.connect(this.analyser!);
    } catch (e) {
      console.warn("[Audio] Mic access denied:", e);
    }
  }

  disconnectMic(): void {
    this.micSource?.disconnect();
    this.micSource = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
  }

  async playBase64(data: string, _format: string): Promise<void> {
    const ctx = this.getContext();
    if (ctx.state === "suspended") await ctx.resume();

    const binary = atob(data);
    const ab = new ArrayBuffer(binary.length);
    const view = new Uint8Array(ab);
    for (let i = 0; i < binary.length; i++) view[i] = binary.charCodeAt(i);

    const audioBuffer = await ctx.decodeAudioData(ab);
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    // The analyser only measures. Wiring it to the speakers would also play the
    // microphone back while the user talks.
    source.connect(this.analyser!);
    source.connect(ctx.destination);
    source.start();

    return new Promise((resolve) => {
      source.onended = () => resolve();
    });
  }

  getAudioLevel(): number {
    if (!this.analyser) return 0;
    this.analyser.getByteFrequencyData(this.frequencyData);
    const sum = this.frequencyData.reduce((a, b) => a + b, 0);
    return sum / (this.frequencyData.length * 255);
  }

  async ensureResumed(): Promise<void> {
    const ctx = this.getContext();
    if (ctx.state === "suspended") await ctx.resume();
  }
}
