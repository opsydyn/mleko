import { Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { layerChoices } from "./choices";

// Storage for tests: a page's own, held in a map.
export function storage(entries: Record<string, string> = {}): Storage {
  const items = new Map(Object.entries(entries));
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}
// Storage that is switched off: it reads nothing and takes nothing.
export const refusing: Storage = {
  length: 0,
  clear() {},
  getItem: () => {
    throw new Error("Storage is off");
  },
  key: () => null,
  removeItem() {},
  setItem: () => {
    throw new Error("Storage is full");
  },
};

/** The choice store, on `store`. */
export const keptIn = (store: Storage) =>
  layerChoices.pipe(Layer.provide(KeyValueStore.layerStorage(() => store)));
