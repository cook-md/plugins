import * as assert from 'assert';
import { LOCKED_TEXT } from './badge';
import { output } from './badge.spec';
import { CooklangApi, OpenReportArgs, PluginReportResult } from './cooklang-api';
import { GutOutput } from './gut-template';
import { GutCheckBadgeProvider } from './provider';
import { OpenReportCommand, uriFromArgument } from './report-command';
import { GutCheckSettings, readSettings } from './settings';

const RECIPE = { version: 1, uri: 'file:///ws/Stew.cook', path: 'Stew.cook', scale: 2 };
const MENU = { version: 1, uri: 'file:///ws/week.menu', path: 'week.menu', scale: 3 };

const ok = (change: Partial<GutOutput>): PluginReportResult => ({ ok: true, output: JSON.stringify(output(change)) });
const failure = (reason: 'unauthenticated' | 'forbidden' | 'network' | 'server' | 'template'): PluginReportResult => ({ ok: false, reason, message: 'why' });

class Fixture {
    features = new Set(['nutrition_api']);
    results: PluginReportResult[] = [];
    renders: Array<{ uri: string; template: string; scale: number }> = [];
    logs: string[] = [];
    texts = new Map([[RECIPE.uri, '---\nservings: 4\n---\nChop @onion{1}.']]);
    settings: GutCheckSettings = { fibreTarget: 25, showWhenLocked: true };

    provider(): GutCheckBadgeProvider {
        const api = new CooklangApi(async (command, ...args) => {
            if (command === 'cooklang.api.hasFeature') {
                return this.features.has((args[0] as { name: string }).name);
            }
            this.renders.push(args[0] as { uri: string; template: string; scale: number });
            return this.results.shift() ?? ok({ kind: 'recipe' });
        }, async () => []);
        return new GutCheckBadgeProvider(api, message => this.logs.push(message), () => this.settings, async uri => this.texts.get(uri));
    }
}

describe('GutCheckBadgeProvider', () => {
    it('ignores arguments that are not a preview context', async () => {
        assert.strictEqual(await new Fixture().provider().provide({ nope: true }), undefined);
    });

    it('divides a scaled recipe by its scaled servings', async () => {
        const fixture = new Fixture();
        await fixture.provider().provide(RECIPE);
        assert.strictEqual(fixture.renders[0].scale, 2);
        assert.ok(fixture.renders[0].template.startsWith('{%- set spec = {"fibreTarget":25,"servings":8,"servingsKnown":true} -%}'));
    });

    it('counts a recipe without servings as one', async () => {
        const fixture = new Fixture();
        fixture.texts.set(RECIPE.uri, 'Chop @onion{1}.');
        const badge = await fixture.provider().provide(RECIPE);
        assert.ok(fixture.renders[0].template.includes('"servings":1,"servingsKnown":false'));
        assert.ok(badge?.tooltipMarkdown.includes('whole recipe'));
    });

    it('renders a plan at 1× and asks again every time', async () => {
        const fixture = new Fixture();
        fixture.results = [ok({}), ok({ fibre: 10 })];
        const provider = fixture.provider();
        assert.deepStrictEqual([(await provider.provide(MENU))?.tone, (await provider.provide(MENU))?.tone], ['good', 'neutral']);
        assert.deepStrictEqual(fixture.renders.map(r => r.scale), [1, 1]);
    });

    it('keeps a recipe result until its text changes, but not one with too few matches', async () => {
        const fixture = new Fixture();
        const provider = fixture.provider();
        fixture.results = [ok({ kind: 'recipe', withheld: true })];
        await provider.provide(RECIPE);
        await provider.provide(RECIPE);
        await provider.provide(RECIPE);
        assert.strictEqual(fixture.renders.length, 2);
        fixture.texts.set(RECIPE.uri, 'Chop @leek{1}.');
        await provider.provide(RECIPE);
        assert.strictEqual(fixture.renders.length, 3);
        provider.clearCache();
        await provider.provide(RECIPE);
        assert.strictEqual(fixture.renders.length, 4);
    });

    it('locks without a plan, and when the service refuses', async () => {
        const fixture = new Fixture();
        fixture.features.clear();
        assert.strictEqual((await fixture.provider().provide(RECIPE))?.text, LOCKED_TEXT);
        assert.strictEqual(fixture.renders.length, 0);
        fixture.features.add('nutrition_api');
        for (const reason of ['unauthenticated', 'forbidden'] as const) {
            fixture.results = [failure(reason)];
            assert.strictEqual((await fixture.provider().provide(RECIPE))?.text, LOCKED_TEXT);
        }
    });

    it('shows Gut ? for every other failure and logs it once', async () => {
        const fixture = new Fixture();
        const provider = fixture.provider();
        for (const result of [failure('network'), failure('network'), failure('server'), failure('template'), { ok: true, output: 'no json' } as const, ok({ kind: 'plan' })]) {
            fixture.results = [result];
            assert.strictEqual((await provider.provide(RECIPE))?.text, 'Gut ?');
        }
        assert.strictEqual(fixture.logs.length, 4);
    });
});

describe('OpenReportCommand', () => {
    it('opens the html report, or says that the editor is too old', async () => {
        const opened: OpenReportArgs[] = [];
        const command = (commands: string[]) => new OpenReportCommand(
            new CooklangApi(async (_, ...args) => { opened.push(args[0] as OpenReportArgs); }, async () => commands),
            () => ({ fibreTarget: 30, showWhenLocked: true }), async () => '---\nservings: 2\n---\n');
        assert.strictEqual(await command([]).open(RECIPE.uri), false);
        assert.strictEqual(await command(['cooklang.api.openReport']).open(RECIPE.uri), true);
        assert.deepStrictEqual([opened.length, opened[0].label, opened[0].outputFormat, opened[0].scale], [1, 'Gut Check', 'html', 1]);
        assert.ok(opened[0].template.includes('"fibreTarget":30,"servings":2'));
        assert.ok(opened[0].template.length < 64 * 1024, 'the editor refuses longer templates');
    });

    it('takes a uri from the toolbar, the title bar or the active editor', () => {
        assert.strictEqual(uriFromArgument(MENU, undefined), MENU.uri);
        assert.strictEqual(uriFromArgument({ scheme: 'file', toString: () => 'file:///ws/a.md' }, RECIPE.uri), undefined);
        assert.strictEqual(uriFromArgument(undefined, RECIPE.uri), RECIPE.uri);
    });
});

describe('readSettings', () => {
    it('falls back to the defaults for malformed values', () => {
        const read = (values: Record<string, unknown>) => readSettings(key => values[key]);
        assert.deepStrictEqual(read({}), { fibreTarget: 25, showWhenLocked: true });
        assert.deepStrictEqual(read({ fibreTarget: '30', showWhenLocked: false }), { fibreTarget: 25, showWhenLocked: false });
        assert.deepStrictEqual(read({ fibreTarget: 0 }).fibreTarget, 25);
        assert.deepStrictEqual(read({ fibreTarget: 38 }).fibreTarget, 38);
    });
});
