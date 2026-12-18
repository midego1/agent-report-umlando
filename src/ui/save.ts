// The only storage the UI writes: its own view state.
import type { JsonValue } from 'orca/host'
import { isFull } from '../room'

/** Writes view state; when Orca's storage is full, the worker makes room and writes it. */
export const saveView = (key: string, value: JsonValue): Promise<void> =>
  orca.storage.set(key, value).catch(async (error: unknown) => {
    if (!isFull(error)) throw error
    await orca.plugin.request('view.save', { key, value })
  })
