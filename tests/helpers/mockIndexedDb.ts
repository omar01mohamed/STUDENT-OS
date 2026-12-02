/// <reference types="node" />

export interface MockDbSnapshot {
  version: number;
  stores: Map<string, Map<string, unknown>>;
}

function cloneValue<T>(val: T): T {
  return structuredClone(val);
}

export class MockIndexedDBFactory {
  private dbs = new Map<string, MockDbSnapshot>();
  private openConnections = new Map<string, Set<MockIDBDatabase>>();
  public simulateBlocked = false;
  public failOnMigration = false;

  seedDatabase(name: string, version: number, stores: Record<string, Record<string, unknown>>) {
    const storeMap = new Map<string, Map<string, unknown>>();
    for (const [storeName, entries] of Object.entries(stores)) {
      const map = new Map<string, unknown>();
      for (const [k, v] of Object.entries(entries)) {
        map.set(k, cloneValue(v));
      }
      storeMap.set(storeName, map);
    }
    this.dbs.set(name, { version, stores: storeMap });
  }

  getRawSnapshot(name: string): MockDbSnapshot | undefined {
    return this.dbs.get(name);
  }

  open(name: string, requestedVersion = 1): MockOpenRequest {
    const req = new MockOpenRequest();

    queueMicrotask(() => {
      if (this.simulateBlocked) {
        req.onblocked?.(new Event('blocked'));
        return;
      }

      const existing = this.dbs.get(name);
      const oldVersion = existing ? existing.version : 0;

      if (existing && requestedVersion < oldVersion) {
        req.error = new DOMException('VersionError', 'VersionError');
        req.onerror?.(new Event('error'));
        return;
      }

      const activeConns = this.openConnections.get(name);
      if (activeConns && requestedVersion > oldVersion) {
        for (const conn of [...activeConns]) {
          conn.onversionchange?.(new Event('versionchange'));
        }
      }

      if (!existing || requestedVersion > oldVersion) {
        const snapshotBeforeUpgrade: MockDbSnapshot = existing
          ? {
              version: existing.version,
              stores: new Map(
                [...existing.stores.entries()].map(([sName, sMap]) => [
                  sName,
                  new Map([...sMap.entries()].map(([k, v]) => [k, cloneValue(v)])),
                ])
              ),
            }
          : { version: 0, stores: new Map() };

        const working: MockDbSnapshot = existing
          ? {
              version: requestedVersion,
              stores: new Map(
                [...existing.stores.entries()].map(([sName, sMap]) => [
                  sName,
                  new Map([...sMap.entries()].map(([k, v]) => [k, cloneValue(v)])),
                ])
              ),
            }
          : { version: requestedVersion, stores: new Map() };

        const db = new MockIDBDatabase(name, working, () => {
          this.openConnections.get(name)?.delete(db);
        });
        const tx = new MockIDBTransaction(working, () => {
          if (existing) {
            this.dbs.set(name, snapshotBeforeUpgrade);
          } else {
            this.dbs.delete(name);
          }
        });
        req.result = db as unknown as IDBDatabase;
        req.transaction = tx as unknown as IDBTransaction;

        try {
          if (this.failOnMigration && oldVersion > 0) {
            throw new Error('Injected migration failure');
          }
          req.onupgradeneeded?.({
            oldVersion,
            newVersion: requestedVersion,
            target: req,
          } as unknown as IDBVersionChangeEvent);

          tx.flush(() => {
            if (tx.aborted) {
              if (existing) {
                this.dbs.set(name, snapshotBeforeUpgrade);
              } else {
                this.dbs.delete(name);
              }
              req.error = new DOMException(
                tx.abortReason || 'Upgrade transaction aborted',
                'AbortError'
              );
              req.onerror?.(new Event('error'));
              return;
            }
            this.dbs.set(name, working);
            if (!this.openConnections.has(name)) {
              this.openConnections.set(name, new Set());
            }
            this.openConnections.get(name)!.add(db);
            req.onsuccess?.(new Event('success'));
          });
        } catch (err) {
          tx.aborted = true;
          tx.abortReason = err instanceof Error ? err.message : 'Upgrade failed';
          if (existing) {
            this.dbs.set(name, snapshotBeforeUpgrade);
          } else {
            this.dbs.delete(name);
          }
          req.error = new DOMException(tx.abortReason, 'AbortError');
          req.onerror?.(new Event('error'));
        }
        return;
      }

      const db = new MockIDBDatabase(name, existing, () => {
        this.openConnections.get(name)?.delete(db);
      });
      if (!this.openConnections.has(name)) {
        this.openConnections.set(name, new Set());
      }
      this.openConnections.get(name)!.add(db);
      req.result = db as unknown as IDBDatabase;
      req.onsuccess?.(new Event('success'));
    });

    return req;
  }
}

class MockOpenRequest {
  result!: IDBDatabase;
  transaction: IDBTransaction | null = null;
  error: DOMException | null = null;
  onupgradeneeded: ((ev: IDBVersionChangeEvent) => void) | null = null;
  onsuccess: ((ev: Event) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onblocked: ((ev: Event) => void) | null = null;
}

class MockRequest<T = unknown> {
  result!: T;
  error: DOMException | null = null;
  onsuccess: ((ev: Event) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
}

class MockCursor {
  key: string;
  value: unknown;
  private storeMap: Map<string, unknown>;
  private stepNext: () => void;

  constructor(
    key: string,
    value: unknown,
    storeMap: Map<string, unknown>,
    stepNext: () => void
  ) {
    this.key = key;
    this.value = cloneValue(value);
    this.storeMap = storeMap;
    this.stepNext = stepNext;
  }

  update(nextValue: unknown) {
    this.storeMap.set(this.key, cloneValue(nextValue));
  }

  continue() {
    this.stepNext();
  }
}

class MockObjectStore {
  private storeMap: Map<string, unknown>;
  private tx: MockIDBTransaction;

  constructor(storeMap: Map<string, unknown>, tx: MockIDBTransaction) {
    this.storeMap = storeMap;
    this.tx = tx;
  }

  get(key: string): MockRequest<unknown> {
    const req = new MockRequest<unknown>();
    this.tx.schedule(() => {
      req.result = cloneValue(this.storeMap.get(key));
      req.onsuccess?.(new Event('success'));
    });
    return req;
  }

  put(value: unknown, key: string): MockRequest<string> {
    const req = new MockRequest<string>();
    this.tx.schedule(() => {
      this.storeMap.set(key, cloneValue(value));
      req.result = key;
      req.onsuccess?.(new Event('success'));
    });
    return req;
  }

  delete(key: string): MockRequest<undefined> {
    const req = new MockRequest<undefined>();
    this.tx.schedule(() => {
      this.storeMap.delete(key);
      req.result = undefined;
      req.onsuccess?.(new Event('success'));
    });
    return req;
  }

  openCursor(): MockRequest<MockCursor | null> {
    const req = new MockRequest<MockCursor | null>();
    const entries = [...this.storeMap.entries()];
    let idx = 0;

    const emitNext = () => {
      this.tx.schedule(() => {
        if (this.tx.aborted) return;
        if (idx >= entries.length) {
          req.result = null;
          req.onsuccess?.(new Event('success'));
          return;
        }
        const [k, v] = entries[idx++];
        req.result = new MockCursor(k, v, this.storeMap, emitNext);
        req.onsuccess?.(new Event('success'));
      });
    };

    emitNext();
    return req;
  }
}

class MockIDBTransaction {
  private snapshot: MockDbSnapshot;
  private onAbortRollback?: () => void;
  private pendingOps = 0;
  private finished = false;
  public aborted = false;
  public abortReason = '';
  public error: DOMException | null = null;
  public oncomplete: ((ev: Event) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  public onabort: ((ev: Event) => void) | null = null;

  constructor(snapshot: MockDbSnapshot, onAbortRollback?: () => void) {
    this.snapshot = snapshot;
    this.onAbortRollback = onAbortRollback;
  }

  objectStore(name: string): MockObjectStore {
    const storeMap = this.snapshot.stores.get(name);
    if (!storeMap) {
      throw new DOMException(`Object store "${name}" not found`, 'NotFoundError');
    }
    return new MockObjectStore(storeMap, this);
  }

  schedule(fn: () => void) {
    this.pendingOps += 1;
    queueMicrotask(() => {
      if (!this.aborted) {
        fn();
      }
      this.pendingOps -= 1;
      this.maybeComplete();
    });
  }

  abort() {
    if (this.aborted) return;
    this.aborted = true;
    this.onAbortRollback?.();
    this.onabort?.(new Event('abort'));
  }

  flush(done: () => void) {
    const poll = () => {
      if (this.pendingOps <= 0 || this.aborted) {
        done();
      } else {
        queueMicrotask(poll);
      }
    };
    queueMicrotask(poll);
  }

  private maybeComplete() {
    if (!this.finished && !this.aborted && this.pendingOps === 0) {
      this.finished = true;
      this.oncomplete?.(new Event('complete'));
    }
  }
}

class MockIDBDatabase {
  name: string;
  private snapshot: MockDbSnapshot;
  private onCloseCleanup: () => void;
  closed = false;
  onversionchange: ((ev: Event) => void) | null = null;
  onclose: ((ev: Event) => void) | null = null;

  constructor(name: string, snapshot: MockDbSnapshot, onCloseCleanup: () => void) {
    this.name = name;
    this.snapshot = snapshot;
    this.onCloseCleanup = onCloseCleanup;
  }

  get objectStoreNames(): { contains: (name: string) => boolean } {
    return {
      contains: (storeName: string) => this.snapshot.stores.has(storeName),
    };
  }

  createObjectStore(name: string) {
    if (!this.snapshot.stores.has(name)) {
      this.snapshot.stores.set(name, new Map());
    }
  }

  transaction(_storeNames: string | string[], _mode?: IDBTransactionMode): IDBTransaction {
    if (this.closed) {
      throw new DOMException('Database connection is closing', 'InvalidStateError');
    }
    return new MockIDBTransaction(this.snapshot) as unknown as IDBTransaction;
  }

  close() {
    this.closed = true;
    this.onCloseCleanup();
    this.onclose?.(new Event('close'));
  }
}
