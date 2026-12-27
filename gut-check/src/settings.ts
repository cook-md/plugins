export interface GutCheckSettings {
    /** Grams of fibre a day that turn a plan's pill green. */
    fibreTarget: number;
    /** Show a greyed `🔒 Gut` pill when the plan lacks nutrition data. */
    showWhenLocked: boolean;
}

/** EFSA's adequate intake for adults. */
export const DEFAULT_FIBRE_TARGET = 25;

/** Reads one setting under `gutCheck.`; extension.ts passes `getConfiguration('gutCheck').get`. */
export type ReadSetting = (key: string) => unknown;

/** Normalises the raw `gutCheck.*` values; anything malformed falls back to its default. */
export function readSettings(read: ReadSetting): GutCheckSettings {
    const target = read('fibreTarget');
    return {
        fibreTarget: typeof target === 'number' && target >= 1 && target <= 100 ? target : DEFAULT_FIBRE_TARGET,
        showWhenLocked: read('showWhenLocked') !== false,
    };
}
