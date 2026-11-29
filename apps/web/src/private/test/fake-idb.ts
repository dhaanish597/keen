// A very small in-memory IDBFactory for unit tests: one database, object stores with out-of-line
// keys, get/put/delete, upgrade on first open, completion events, and injectable failures.
// jsdom has no IndexedDB. Real-browser coverage runs the same contract in Playwright.

type Handler<T> = ((event: T) => void) | null;

export class FakeRequest<T = unknown> {
  result: T | undefined;
  error: DOMException | null = null;
  onsuccess: Handler<{ target: FakeRequest<T> }> = null;
  onerror: Handler<{ target: FakeRequest<T> }> = null;
  onupgradeneeded: Handler<{ target: FakeRequest<T> }> = null;
}

export type FakeFailures = { put?: DOMException; get?: DOMException; open?: DOMException };

class FakeStore {
  private readonly data: Map<string, unknown>;
  private readonly tx: FakeTransaction;
  private readonly failures: FakeFailures;
  constructor(data: Map<string, unknown>, tx: FakeTransaction, failures: FakeFailures) {
    this.data = data;
    this.tx = tx;
    this.failures = failures;
  }
  private run<T>(work: () => T, failure?: DOMException): FakeRequest<T> {
    const request = new FakeRequest<T>();
    this.tx.pending += 1;
    setTimeout(() => {
      if (failure) {
        request.error = failure;
        request.onerror?.({ target: request });
        this.tx.fail(failure);
      } else {
        request.result = work();
        request.onsuccess?.({ target: request });
      }
      this.tx.pending -= 1;
      this.tx.maybeComplete();
    }, 0);
    return request;
  }
  get(key: string) {
    return this.run(() => this.data.get(key), this.failures.get);
  }
  put(value: unknown, key: string) {
    return this.run(() => (this.data.set(key, value), key), this.failures.put);
  }
  delete(key: string) {
    return this.run(() => (this.data.delete(key), undefined));
  }
}

class FakeTransaction {
  pending = 0;
  error: DOMException | null = null;
  oncomplete: Handler<unknown> = null;
  onerror: Handler<unknown> = null;
  onabort: Handler<unknown> = null;
  private failed = false;
  private readonly stores: Map<string, Map<string, unknown>>;
  private readonly failures: FakeFailures;
  constructor(stores: Map<string, Map<string, unknown>>, failures: FakeFailures) {
    this.stores = stores;
    this.failures = failures;
  }
  objectStore(name: string): FakeStore {
    const data = this.stores.get(name);
    if (!data) throw new DOMException("no such store", "NotFoundError");
    return new FakeStore(data, this, this.failures);
  }
  fail(error: DOMException): void {
    this.failed = true;
    this.error = error;
    this.onerror?.({});
    this.onabort?.({});
  }
  maybeComplete(): void {
    if (this.pending === 0 && !this.failed) setTimeout(() => this.oncomplete?.({}), 0);
  }
}

export class FakeDatabase {
  readonly stores = new Map<string, Map<string, unknown>>();
  readonly failures: FakeFailures;
  constructor(failures: FakeFailures) {
    this.failures = failures;
  }
  createObjectStore(name: string): void {
    this.stores.set(name, new Map());
  }
  transaction(name: string): FakeTransaction {
    if (!this.stores.has(name)) throw new DOMException("no such store", "NotFoundError");
    const tx = new FakeTransaction(this.stores, this.failures);
    setTimeout(() => tx.maybeComplete(), 0);
    return tx;
  }
  close(): void {}
}

export class FakeIDBFactory {
  readonly failures: FakeFailures = {};
  private db: FakeDatabase | null = null;
  opened = 0;
  open(_name: string, _version?: number): FakeRequest<FakeDatabase> {
    const request = new FakeRequest<FakeDatabase>();
    this.opened += 1;
    setTimeout(() => {
      if (this.failures.open) {
        request.error = this.failures.open;
        request.onerror?.({ target: request });
        return;
      }
      const fresh = this.db === null;
      this.db ??= new FakeDatabase(this.failures);
      request.result = this.db;
      if (fresh) request.onupgradeneeded?.({ target: request });
      request.onsuccess?.({ target: request });
    }, 0);
    return request;
  }
  /** The raw stored values, to prove what is and is not written. */
  dump(): Readonly<Record<string, unknown>> {
    return Object.fromEntries([...(this.db?.stores.get("private") ?? new Map())]);
  }
}
