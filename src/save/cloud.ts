import type { Cloud } from './slot';

interface Snapshot { exists: boolean; data(): unknown; metadata: { fromCache: boolean } }
interface Doc {
  set(data: Record<string, unknown>): Promise<void>;
  onSnapshot(next: (snap: Snapshot) => void, error: () => void): () => void;
}
interface Host {
  use(name: 'db'): Promise<{ doc(path: string): Doc } | null>;
  use(name: 'user'): Promise<{ id(): Promise<string | null> } | null>;
}

/**
 * claude.ai で公開したページだけにある保存先。同じ人の PC と iPhone で続きを共有できる。
 * 保存は本人だけが読める場所に置く。GitHub Pages などほかの場所では null。
 */
export async function openCloud(): Promise<Cloud | null> {
  const host = (globalThis as { claude?: Host }).claude;
  if (!host?.use) return null;
  const [db, user] = await Promise.all([host.use('db'), host.use('user')]);
  const id = await user?.id();
  if (!db || !id) return null;
  const doc = (name: string) => db.doc(`data/users/${id}/${name}`);
  return {
    watch: (name, next, fail) => {
      doc(name).onSnapshot((snap) => next(snap.exists ? snap.data() : undefined, !snap.metadata.fromCache), fail);
    },
    write: (name, entry) => doc(name).set(entry),
  };
}
