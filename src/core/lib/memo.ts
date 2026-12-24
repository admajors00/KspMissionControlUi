/**
 * The last answer, kept while it's asked again for the same inputs: for a sum several readers want in one frame (the
 * closest approach, read by the 3D map and by each module showing a target field). Inputs are compared by a key the
 * caller builds from their values.
 */
export class LastAnswer<T> {
  private last: { key: string; value: T } | null = null;

  get(key: string, work: () => T): T {
    if (this.last?.key !== key) this.last = { key, value: work() };
    return this.last.value;
  }
}
