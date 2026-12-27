import * as assert from 'assert';
import { MAX_TEXT_LENGTH, badgeFor, errorBadge, lockedBadge, pillText } from './badge';
import { GutOutput } from './gut-template';
import { FOOTER, MAX_HOVER_LENGTH, OLD_EDITOR_NOTE } from './hover';

const names = (count: number): string[] => Array.from({ length: count }, (_, i) => `plant ${i}`);

export function output(change: Partial<GutOutput> = {}): GutOutput {
    return {
        kind: 'plan', days: 7, people: 2, fibre: 27.4, hasFacts: true, plants: names(18), more: false, withheld: false,
        fermented: ['yogurt'], noFibre: [], unlabelled: [], unmatched: [], refs: [], missing: [], noServings: [], matched: 20, total: 20, ...change,
    };
}

describe('pillText', () => {
    it('shows fibre and the plant count', () => {
        assert.strictEqual(pillText(output()), 'Fibre 27 g · 18 plants');
        assert.strictEqual(pillText(output({ more: true })), 'Fibre 27 g · 18+ plants');
        assert.strictEqual(pillText(output({ fibre: 0.3, plants: ['onion'] })), 'Fibre <1 g · 1 plant');
        assert.strictEqual(pillText(output({ fibre: 0, plants: [] })), 'Fibre 0 g · 0 plants');
    });

    it('drops the plants when the text would not fit, or when they are not known', () => {
        assert.strictEqual(pillText(output({ fibre: 127, plants: names(118), more: true })), 'Fibre 127 g');
        assert.strictEqual(pillText(output({ hasFacts: false, plants: [], more: true })), 'Fibre 27 g');
    });

    it('never exceeds what the editor accepts', () => {
        for (const fibre of [0, 0.2, 9, 27, 99, 100, 1234]) {
            for (const count of [0, 1, 9, 10, 99, 100, 250]) {
                for (const more of [true, false]) {
                    assert.ok(pillText(output({ fibre, plants: names(count), more })).length <= MAX_TEXT_LENGTH);
                }
            }
        }
    });
});

describe('badgeFor', () => {
    it('is green only for a plan that reaches the target, and never red', () => {
        const tone = (change: Partial<GutOutput>, target = 25) => badgeFor(output(change), target, true).tone;
        assert.strictEqual(tone({ fibre: 27 }), 'good');
        assert.strictEqual(tone({ fibre: 24.6 }), 'good', 'the pill reads 25 g');
        assert.strictEqual(tone({ fibre: 24.4 }), 'neutral');
        assert.strictEqual(tone({ fibre: 2 }), 'neutral');
        assert.strictEqual(tone({ fibre: 27 }, 30), 'neutral');
        assert.strictEqual(tone({ kind: 'recipe', fibre: 40 }), 'neutral');
    });

    it('shows the plants but no fibre when a plan recipe has no servings', () => {
        const badge = badgeFor(output({ kind: 'plan', fibre: 89, noServings: ['Soup'] }), 25, true);
        assert.match(badge.text, /^Fibre \? · \d+/);
        assert.strictEqual(badge.tone, 'warning');
        assert.match(badge.tooltipMarkdown ?? '', /not known.*Soup.*Add `servings:`/);
        assert.ok(!(badge.tooltipMarkdown ?? '').includes('89'));
    });

    it('shows no figures when too much is missing', () => {
        const badge = badgeFor(output({ withheld: true, matched: 3, total: 9, unmatched: ['x*y'] }), 25, true);
        assert.deepStrictEqual([badge.text, badge.tone], ['Gut ?', 'warning']);
        assert.ok(badge.tooltipMarkdown.includes('3 of 9 ingredients were found'));
        assert.ok(badge.tooltipMarkdown.includes('Not in the food data: x\\*y'));
        assert.ok(!badge.tooltipMarkdown.includes('Fibre:'));
    });
});

describe('hover', () => {
    const hover = (change: Partial<GutOutput>, servingsKnown = true) => badgeFor(output(change), 25, servingsKnown).tooltipMarkdown;

    it('lists plants, fermented foods and every gap, and ends with the footer', () => {
        const text = hover({ plants: ['onion', 'wheat'], more: true, noFibre: ['stock cube'], unlabelled: ['jam'], unmatched: ['mochi'], refs: ['Pesto'], missing: ['Pie'] });
        for (const part of ['7 days', '2 people', 'Plants: **2 or more** · onion, wheat', 'Usually hold live cultures: yogurt',
            'Fibre not known: stock cube', 'Plants not known: jam', 'Not in the food data: mochi', 'Linked recipes, not included: Pesto', 'could not be opened: Pie']) {
            assert.ok(text.includes(part), part);
        }
        assert.ok(text.endsWith(FOOTER));
    });

    it('says what a recipe is counted per', () => {
        assert.ok(hover({ kind: 'recipe' }).includes('Per serving'));
        assert.ok(hover({ kind: 'recipe' }, false).includes('whole recipe'));
    });

    it('asks for a newer editor when no food carried plant data', () => {
        const text = hover({ hasFacts: false, plants: [], unlabelled: ['onion'] });
        assert.ok(text.includes(OLD_EDITOR_NOTE));
        assert.ok(!text.includes('Plants not known'));
    });

    it('keeps the footer when the plant list is very long', () => {
        const text = hover({ plants: Array.from({ length: 400 }, (_, i) => `a plant with a long name ${i}`) });
        assert.ok(text.length <= MAX_HOVER_LENGTH);
        assert.ok(text.endsWith(FOOTER));
    });
});

describe('other badges', () => {
    it('can hide the locked pill', () => {
        assert.strictEqual(lockedBadge(true)?.text, '🔒 Gut');
        assert.strictEqual(lockedBadge(false), undefined);
    });

    it('does not show a failure as a low result', () => {
        const badge = errorBadge('network', 'no [route]');
        assert.deepStrictEqual([badge.text, badge.tone], ['Gut ?', 'warning']);
        assert.ok(badge.tooltipMarkdown.includes('no \\[route\\]'));
    });
});
