import { GutOutput } from './gut-template';
import { escapeMarkdown, formatNames } from './markdown';

/** The editor truncates `tooltipMarkdown` at 4000 characters; stay clear of it. */
export const MAX_HOVER_LENGTH = 3900;

export const FOOTER = '_Describes the food, not your gut. Not medical advice._';

/** Tooltip of the greyed `🔒 Gut` pill. */
export const LOCKED_TOOLTIP = `**Gut Check** · with Cook Basic and Pro

Sign in to cook.md with a Cook Basic or Pro plan to see fibre, plant variety and fermented foods in your recipes and meal plans.

[See plans](https://cook.md/pricing)`;

export const OLD_EDITOR_NOTE = 'No plant data for these foods. An older Cook Editor cannot show it: update it to see plants and fermented foods.';

function plural(count: number, one: string, many: string): string {
    return `${count} ${count === 1 ? one : many}`;
}

/** Whole grams; a trace is not shown as zero. */
export function formatGrams(grams: number): string {
    return grams > 0 && grams < 0.5 ? '<1' : String(Math.round(grams));
}

function basisLine(result: GutOutput, servingsKnown: boolean): string {
    if (result.kind === 'plan') {
        return `Per person per day (${plural(result.people, 'person', 'people')} × ${plural(result.days, 'day', 'days')})`;
    }
    return servingsKnown ? 'Per serving' : 'No `servings:` in the frontmatter, so this is the whole recipe.';
}

/** What could not be checked, one line per reason. */
function gaps(result: GutOutput): string[] {
    const lines: Array<[string, string[]]> = [
        ['Not in the food data', result.unmatched],
        ['Fibre not known', result.noFibre],
        ['Plants not known', result.hasFacts ? result.unlabelled : []],
        ['Linked recipes, not included', result.refs],
        ['Recipes that could not be opened', result.missing],
    ];
    return lines.filter(([, names]) => names.length > 0).map(([label, names]) => `${label}: ${formatNames(names)}`);
}

export function hoverMarkdown(result: GutOutput, fibreTarget: number, servingsKnown: boolean): string {
    const blocks: string[] = [];
    if (result.withheld) {
        blocks.push('**Gut Check** · not enough data', result.total === 0
            ? 'There are no ingredients that could be checked.'
            : `${result.matched} of ${result.total} ingredients were found, so the figures would mislead.`);
    } else {
        blocks.push('**Gut Check**', basisLine(result, servingsKnown));
        blocks.push(result.noServings.length > 0
            ? `Fibre: **not known**. These recipes have no \`servings:\`, so each serving counts as the whole recipe: ${formatNames(result.noServings)}. Add \`servings:\` to them.`
            : `Fibre: **${formatGrams(result.fibre)} g**${result.kind === 'plan' ? ` (target ${fibreTarget} g a day)` : ` (a whole day: ${fibreTarget} g)`}`);
        if (result.hasFacts) {
            blocks.push(`Plants: **${result.plants.length}${result.more ? ' or more' : ''}**${result.plants.length > 0 ? ` · ${result.plants.map(escapeMarkdown).join(', ')}` : ''}`);
            blocks.push(`Usually hold live cultures: ${result.fermented.length > 0 ? formatNames(result.fermented) : 'none found'}`);
        } else {
            blocks.push(OLD_EDITOR_NOTE);
        }
    }
    blocks.push(...gaps(result));
    // The footer always stays; a long plant list gives way.
    const body = blocks.join('\n\n');
    const room = MAX_HOVER_LENGTH - FOOTER.length - 3;
    return `${body.length > room ? `${body.slice(0, room)}…` : body}\n\n${FOOTER}`;
}

/** Tooltip for a render that failed; the message is escaped. */
export function errorTooltip(reason: string, message: string): string {
    return [
        '**Gut Check** · unavailable',
        `The food data could not be read (${escapeMarkdown(reason)}): ${escapeMarkdown(message.slice(0, 300))}`,
        'The pill refreshes on the next edit.',
    ].join('\n\n');
}
