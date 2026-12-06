import { applyLook } from "../develop/looks";
import type { EditSettings } from "../develop/settings";
import { loadEdit, saveEdit } from "./edits";

/** Pastes a copied edit onto each photo, keeping every photo's own crop and masks. */
export async function pasteLook(
  photoIds: string[],
  look: EditSettings,
): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  for (const id of photoIds) {
    try {
      const existing = await loadEdit(id);
      await saveEdit(id, applyLook(look, existing));
      done++;
    } catch {
      failed++;
    }
  }
  return { done, failed };
}
