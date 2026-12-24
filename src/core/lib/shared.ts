/**
 * One answer shared by everyone who asks within a short time: while a request is out, later callers get the same
 * promise; once it has answered, the answer is reused for `freshMs`. Tied to an owner (a kRPC session, say), so an
 * answer from an old connection is never handed out on a new one. A failed request isn't kept.
 */
export class SharedRequest<T> {
  private last: { owner: unknown; value: Promise<T>; answeredAt: number | null } | null = null;

  constructor(
    private readonly freshMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  get(owner: unknown, ask: () => Promise<T>): Promise<T> {
    const l = this.last;
    if (l && l.owner === owner && (l.answeredAt === null || this.now() - l.answeredAt < this.freshMs)) return l.value;
    const value = ask();
    const entry = { owner, value, answeredAt: null as number | null };
    this.last = entry;
    value.then(
      () => void (entry.answeredAt = this.now()),
      () => void (this.last === entry && (this.last = null)),
    );
    return value;
  }

  /** The next caller asks again (something changed that the answer depends on). */
  forget(): void {
    this.last = null;
  }
}
