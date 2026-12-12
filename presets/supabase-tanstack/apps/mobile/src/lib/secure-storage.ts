import * as SecureStore from "expo-secure-store";

// SecureStore warns above 2048 bytes per value and a Supabase session is larger, so each value is
// split into numbered chunks. Everything stays in the Keychain / Keystore, never in AsyncStorage.
const CHUNK = 1800;
// Keys may hold only letters, digits, ".", "-" and "_".
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");
const countKey = (key: string) => `${safe(key)}.n`;
const chunkKey = (key: string, index: number) => `${safe(key)}.${index}`;

async function removeChunks(key: string) {
  const count = Number((await SecureStore.getItemAsync(countKey(key))) ?? 0);
  for (let index = 0; index < count; index++)
    await SecureStore.deleteItemAsync(chunkKey(key, index));
  await SecureStore.deleteItemAsync(countKey(key));
}

/** The storage interface supabase-js expects, backed by the device's encrypted key store. */
export const secureStorage = {
  async getItem(key: string) {
    const count = Number((await SecureStore.getItemAsync(countKey(key))) ?? 0);
    if (!count) return null;
    const parts: string[] = [];
    for (let index = 0; index < count; index++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, index));
      // A missing chunk means an interrupted write; treat the session as absent, not corrupt.
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join("");
  },
  async setItem(key: string, value: string) {
    await removeChunks(key);
    const count = Math.ceil(value.length / CHUNK);
    for (let index = 0; index < count; index++)
      await SecureStore.setItemAsync(
        chunkKey(key, index),
        value.slice(index * CHUNK, (index + 1) * CHUNK),
      );
    await SecureStore.setItemAsync(countKey(key), String(count));
  },
  removeItem: removeChunks,
};
