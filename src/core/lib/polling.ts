/**
 * Runs one task every `intervalMs` while at least one watcher is interested, however many there are. Calls never
 * overlap: asking again while one runs returns that run.
 */
export class PolledTask {
  private watchers = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight: Promise<void> | null = null;

  constructor(
    private readonly task: () => Promise<void>,
    private readonly intervalMs: number,
  ) {}

  /** Start watching (the task runs straight away). Returns the function that stops. */
  watch(): () => void {
    this.watchers++;
    void this.run();
    this.timer ??= setInterval(() => void this.run(), this.intervalMs);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      if (--this.watchers === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  run(): Promise<void> {
    return (this.inflight ??= this.task().finally(() => (this.inflight = null)));
  }
}
