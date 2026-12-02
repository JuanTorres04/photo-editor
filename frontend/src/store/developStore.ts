import { create } from "zustand";
import { DEFAULT_SETTINGS } from "../develop/settings";
import type { EditSettings, SettingKey } from "../develop/settings";
import type { CurveChannel, Point } from "../develop/curves";
import { saveEdit } from "../lib/edits";
import { useToastStore } from "./toastStore";
import type { CropSettings } from "../develop/geometry";
import { DEFAULT_GRADING, DEFAULT_MIXER } from "../develop/grading";
import type { Grade, GradeRange, MixKind } from "../develop/grading";
import type { Mask } from "../develop/masks";

const SAVE_DELAY_MS = 700;
const GROUP_WINDOW_MS = 600;
const MAX_HISTORY = 100;

let timer: number | undefined;
let lastKey: string | null = null;
let lastChange = 0;

interface DevelopState {
  photoId: string | null;
  settings: EditSettings;
  savedJson: string;
  saving: boolean;
  saveFailed: boolean;
  past: EditSettings[];
  future: EditSettings[];
  open: (photoId: string, settings: EditSettings) => void;
  setValue: (key: SettingKey, value: number) => void;
  setCurve: (
    channel: CurveChannel,
    points: Point[],
    discrete?: boolean,
  ) => void;
  setCrop: (crop: CropSettings, key: string, discrete?: boolean) => void;
  setGrade: (
    range: GradeRange,
    patch: Partial<Grade>,
    key: string,
    discrete?: boolean,
  ) => void;
  setMix: (kind: MixKind, index: number, value: number) => void;
  resetGrading: () => void;
  resetMixer: () => void;
  resetKey: (key: SettingKey) => void;
  resetAll: () => void;
  applySettings: (settings: EditSettings) => void;
  undo: () => void;
  redo: () => void;
  flush: () => Promise<void>;
  setMask: (
    id: string,
    update: (mask: Mask) => Mask,
    key: string,
    options?: { discrete?: boolean; sticky?: boolean },
  ) => void;
  addMask: (mask: Mask) => void;
  removeMask: (id: string) => void;
  endGroup: () => void;
}

export const useDevelopStore = create<DevelopState>((set, get) => {
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void get().flush(), SAVE_DELAY_MS);
  };

  /** Remembers the current settings so the next change can be undone. */
  const remember = () => {
    const { settings, past } = get();
    set({ past: [...past, settings].slice(-MAX_HISTORY), future: [] });
  };

  return {
    photoId: null,
    settings: DEFAULT_SETTINGS,
    savedJson: JSON.stringify(DEFAULT_SETTINGS),
    saving: false,
    saveFailed: false,
    past: [],
    future: [],

    open: (photoId, settings) => {
      window.clearTimeout(timer);
      lastKey = null;
      set({
        photoId,
        settings,
        savedJson: JSON.stringify(settings),
        saving: false,
        saveFailed: false,
        past: [],
        future: [],
      });
    },

    setValue: (key, value) => {
      // One drag of a slider is one undo step: only start a new step for a different slider or after a pause
      const now = Date.now();
      if (key !== lastKey || now - lastChange > GROUP_WINDOW_MS) remember();
      lastKey = key;
      lastChange = now;
      set((state) => ({ settings: { ...state.settings, [key]: value } }));
      schedule();
    },

    setCurve: (channel, points, discrete = false) => {
      // Dragging a point is one undo step; presets and removing a point are steps of their own
      const key = `curve:${channel}`;
      const now = Date.now();
      if (discrete || key !== lastKey || now - lastChange > GROUP_WINDOW_MS)
        remember();
      lastKey = discrete ? null : key;
      lastChange = now;
      set((state) => ({
        settings: {
          ...state.settings,
          curves: { ...state.settings.curves, [channel]: points },
        },
      }));
      schedule();
    },

    setCrop: (crop, key, discrete = false) => {
      // Dragging the box is one undo step; presets, turns, and flips are steps of their own
      const group = `crop:${key}`;
      const now = Date.now();
      if (discrete || group !== lastKey || now - lastChange > GROUP_WINDOW_MS)
        remember();
      lastKey = discrete ? null : group;
      lastChange = now;
      set((state) => ({ settings: { ...state.settings, crop } }));
      schedule();
    },

    setGrade: (range, patch, key, discrete = false) => {
      // Dragging a puck or slider is one undo step; resets are steps of their own
      const group = `grade:${range}:${key}`;
      const now = Date.now();
      if (discrete || group !== lastKey || now - lastChange > GROUP_WINDOW_MS)
        remember();
      lastKey = discrete ? null : group;
      lastChange = now;
      set((state) => ({
        settings: {
          ...state.settings,
          grading: {
            ...state.settings.grading,
            [range]: { ...state.settings.grading[range], ...patch },
          },
        },
      }));
      schedule();
    },

    setMix: (kind, index, value) => {
      const group = `mix:${kind}:${index}`;
      const now = Date.now();
      if (group !== lastKey || now - lastChange > GROUP_WINDOW_MS) remember();
      lastKey = group;
      lastChange = now;
      set((state) => {
        const list = [...state.settings.mixer[kind]];
        list[index] = value;
        return {
          settings: {
            ...state.settings,
            mixer: { ...state.settings.mixer, [kind]: list },
          },
        };
      });
      schedule();
    },

    resetGrading: () => {
      lastKey = null;
      remember();
      set((state) => ({
        settings: { ...state.settings, grading: DEFAULT_GRADING },
      }));
      schedule();
    },

    resetMixer: () => {
      lastKey = null;
      remember();
      set((state) => ({
        settings: { ...state.settings, mixer: DEFAULT_MIXER },
      }));
      schedule();
    },

    setMask: (id, update, key, options = {}) => {
      // `sticky` keeps a long drag or a brush stroke as one undo step however slowly it goes
      const group = `mask:${id}:${key}`;
      const now = Date.now();
      if (
        options.discrete ||
        group !== lastKey ||
        (!options.sticky && now - lastChange > GROUP_WINDOW_MS)
      )
        remember();
      lastKey = options.discrete ? null : group;
      lastChange = now;
      set((state) => ({
        settings: {
          ...state.settings,
          masks: state.settings.masks.map((mask) =>
            mask.id === id ? update(mask) : mask,
          ),
        },
      }));
      schedule();
    },

    addMask: (mask) => {
      lastKey = null;
      remember();
      set((state) => ({
        settings: { ...state.settings, masks: [...state.settings.masks, mask] },
      }));
      schedule();
    },

    removeMask: (id) => {
      lastKey = null;
      remember();
      set((state) => ({
        settings: {
          ...state.settings,
          masks: state.settings.masks.filter((mask) => mask.id !== id),
        },
      }));
      schedule();
    },

    endGroup: () => {
      lastKey = null;
    },

    resetKey: (key) => {
      lastKey = null;
      remember();
      set((state) => ({
        settings: { ...state.settings, [key]: DEFAULT_SETTINGS[key] },
      }));
      schedule();
    },

    applySettings: (next) => {
      lastKey = null;
      remember();
      set({ settings: next });
      schedule();
    },

    resetAll: () => get().applySettings(DEFAULT_SETTINGS),

    undo: () => {
      const { past, future, settings } = get();
      const previous = past[past.length - 1];
      if (!previous) return;
      lastKey = null;
      set({
        settings: previous,
        past: past.slice(0, -1),
        future: [settings, ...future].slice(0, MAX_HISTORY),
      });
      schedule();
    },

    redo: () => {
      const { past, future, settings } = get();
      const next = future[0];
      if (!next) return;
      lastKey = null;
      set({
        settings: next,
        past: [...past, settings].slice(-MAX_HISTORY),
        future: future.slice(1),
      });
      schedule();
    },

    flush: async () => {
      window.clearTimeout(timer);
      const { photoId, settings, savedJson, saving } = get();
      const json = JSON.stringify(settings);
      if (!photoId || saving || json === savedJson) return;

      set({ saving: true, saveFailed: false });
      try {
        await saveEdit(photoId, settings);
        if (get().photoId === photoId) set({ savedJson: json });
      } catch {
        if (get().photoId === photoId) set({ saveFailed: true });
        else
          useToastStore
            .getState()
            .push("Couldn't save your last changes to a photo.");
      } finally {
        if (get().photoId === photoId) set({ saving: false });
      }

      // Changes made while the save was in flight get saved too
      const after = get();
      if (
        after.photoId === photoId &&
        !after.saveFailed &&
        JSON.stringify(after.settings) !== after.savedJson
      ) {
        schedule();
      }
    },
  };
});
