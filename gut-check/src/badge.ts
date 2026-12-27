import { PillBadge } from './cooklang-api';
import { GutOutput } from './gut-template';
import { LOCKED_TOOLTIP, errorTooltip, formatGrams, hoverMarkdown } from './hover';

/** The editor drops pills whose text is longer than this (UTF-16 units). */
export const MAX_TEXT_LENGTH = 24;
export const LOCKED_TEXT = '🔒 Gut';
export const UNKNOWN_TEXT = 'Gut ?';

/** `Fibre 27 g · 18 plants`, `18+` when some foods could not be checked; fibre alone when that does not fit or plants are not known; `Fibre ?` when a plan recipe has no servings. */
export function pillText(result: GutOutput): string {
    const fibre = result.noServings.length > 0 ? 'Fibre ?' : `Fibre ${formatGrams(result.fibre)} g`;
    if (!result.hasFacts) {
        return fibre;
    }
    const count = result.plants.length;
    const full = `${fibre} · ${count}${result.more ? '+' : ''} plant${count === 1 && !result.more ? '' : 's'}`;
    return full.length <= MAX_TEXT_LENGTH ? full : fibre;
}

/** Green for a plan that reaches the fibre target, neutral otherwise: never red. */
export function badgeFor(result: GutOutput, fibreTarget: number, servingsKnown: boolean): PillBadge {
    const tooltipMarkdown = hoverMarkdown(result, fibreTarget, servingsKnown);
    if (result.withheld) {
        return { kind: 'pill', text: UNKNOWN_TEXT, tone: 'warning', tooltipMarkdown };
    }
    if (result.noServings.length > 0) {
        return { kind: 'pill', text: pillText(result), tone: 'warning', tooltipMarkdown };
    }
    // The rounded figure decides, so that a pill reading "25 g" is green at a target of 25.
    const reached = result.kind === 'plan' && Math.round(result.fibre) >= fibreTarget;
    return { kind: 'pill', text: pillText(result), tone: reached ? 'good' : 'neutral', tooltipMarkdown };
}

/** Greyed pill with an upgrade hint, or undefined when `gutCheck.showWhenLocked` is off. */
export function lockedBadge(showWhenLocked: boolean): PillBadge | undefined {
    return showWhenLocked ? { kind: 'pill', text: LOCKED_TEXT, tone: 'neutral', tooltipMarkdown: LOCKED_TOOLTIP } : undefined;
}

/** A failed render is not a low result: `Gut ?` with the reason in the hover. */
export function errorBadge(reason: string, message: string): PillBadge {
    return { kind: 'pill', text: UNKNOWN_TEXT, tone: 'warning', tooltipMarkdown: errorTooltip(reason, message) };
}
