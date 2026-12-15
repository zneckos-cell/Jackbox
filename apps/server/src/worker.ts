import type { Decide, SessionRepository } from "./repository.ts";

export class DeadlineWorker {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | undefined;
  private stopped = true;
  private readonly repository: SessionRepository;
  private readonly expire: Decide;
  private readonly onError: () => void;
  private readonly intervalMs: number;
  private readonly maintenance: () => Promise<void>;
  constructor(repository: SessionRepository, expire: Decide, onError: () => void = () => {}, intervalMs = 1000,
    maintenance: () => Promise<void> = async () => {}) {
    this.repository = repository; this.expire = expire; this.onError = onError; this.intervalMs = intervalMs;
    this.maintenance = maintenance;
  }
  async tick() {
    await this.maintenance();
    await this.repository.repair();
    for (let i = 0; i < 100; i++) {
      const job = await this.repository.claim();
      if (!job) break;
      await this.repository.runJob(job, this.expire);
    }
  }
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    const loop = () => {
      if (this.stopped) return;
      this.running = this.tick().catch(() => this.onError()).finally(() => {
        this.running = undefined;
        if (!this.stopped) this.timer = setTimeout(loop, this.intervalMs);
      });
    };
    loop();
  }
  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.running;
  }
}
