// A WebSocket stand-in for tests: records the constructor arguments and everything sent, and lets a
// test drive open, message and close.
type Listener = (event: { data?: unknown; code?: number }) => void;
export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static reset(): void {
    FakeWebSocket.instances = [];
  }
  readonly url: string;
  readonly protocols: readonly string[];
  sent: string[] = [];
  readyState = 0;
  closedWith: number | null = null;
  private readonly listeners = new Map<string, Listener[]>();
  constructor(url: string, protocols: string | string[] = []) {
    this.url = url;
    this.protocols = typeof protocols === "string" ? [protocols] : protocols;
    FakeWebSocket.instances.push(this);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  send(data: string): void {
    if (this.readyState !== 1) throw new Error("not open");
    this.sent.push(data);
  }
  close(code = 1000): void {
    this.closedWith = code;
    this.readyState = 3;
  }
  private emit(type: string, event: { data?: unknown; code?: number } = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  // Test drivers
  open(): void {
    this.readyState = 1;
    this.emit("open");
  }
  receive(data: unknown): void {
    this.emit("message", { data: typeof data === "string" ? data : JSON.stringify(data) });
  }
  drop(code = 1006): void {
    this.readyState = 3;
    this.emit("close", { code });
  }
}
