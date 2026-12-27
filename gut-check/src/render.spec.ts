import * as assert from 'assert';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { GutOutput, buildTemplate, parseGutOutput } from './gut-template';

/**
 * Runs the template through the real report engine against a stub nutrition service. Needs the
 * `cook-nutrition-demo` binary of cook-md/cooklang-reports-nutrition:
 *
 *     cargo build -p cook-nutrition-demo
 *     COOK_NUTRITION_DEMO=…/target/debug/cook-nutrition-demo npm test
 */
const DEMO = process.env.COOK_NUTRITION_DEMO;

type Facts = { plants: string[]; grain: string | null; fermented: string | null };
const plants = (...names: string[]): Facts => ({ plants: names, grain: null, fermented: null });

/** Per 100 g: fibre, fat, facts, warning. Protein and carbohydrate are 10 g each. */
const FOODS: Record<string, { fibre: number; fat: number; facts?: Facts; warning?: object }> = {
    'onion': { fibre: 2, fat: 0, facts: plants('onion') },
    'red onion': { fibre: 2, fat: 0, facts: plants('onion') },
    'chickpeas': { fibre: 12, fat: 5, facts: plants('chickpea') },
    'olive oil': { fibre: 0, fat: 100, facts: plants() },
    'yogurt': { fibre: 0, fat: 3, facts: { plants: [], grain: null, fermented: 'live' } },
    'soy sauce': { fibre: 0, fat: 0, facts: { plants: [], grain: null, fermented: 'inactive' } },
    'white flour': { fibre: 3, fat: 1, facts: { plants: ['wheat'], grain: 'refined', fermented: null } },
    'brown rice': { fibre: 4, fat: 3, facts: { plants: ['rice'], grain: 'whole', fermented: null } },
    'kale': { fibre: 0, fat: 1, facts: plants('kale'), warning: { code: 'macro_defaulted', message: '', details: { fields: ['fiber_g'] } } },
    'jam <b>x</b>': { fibre: 1, fat: 0 },
    'foil': { fibre: 0, fat: 0, warning: { code: 'non_food', message: '', details: {} } },
    'mystery': { fibre: 0, fat: 0, warning: { code: 'nutrition_placeholder', message: '', details: {} } },
};

function aggregate(items: Array<{ ingredient: string; amount: number }>, withFacts: boolean): object {
    const zero = { kcal: 0, protein_g: 0, fat_g: 0, carb_g: 0, fiber_g: 0, sugar_g: 0, sat_fat_g: 0 };
    const totals = { ...zero };
    const found: object[] = [];
    const failures: object[] = [];
    items.forEach((item, index) => {
        const food = FOODS[item.ingredient.toLowerCase()];
        if (!food) {
            failures.push({ index, ingredient: item.ingredient, error: { code: 'ingredient_not_found', message: 'no' } });
            return;
        }
        const share = Number(item.amount) / 100;
        const macros = { ...zero, protein_g: 10 * share, carb_g: 10 * share, fat_g: food.fat * share, fiber_g: food.fibre * share };
        (Object.keys(totals) as Array<keyof typeof totals>).forEach(key => { totals[key] += macros[key]; });
        found.push({
            ingredient: item.ingredient, preparation: 'raw', amount: { value: item.amount, unit: 'g', mass_g: Number(item.amount) }, macros,
            micros: {}, vitamins: {}, source: 'usda', confidence: 'confirmed', warnings: food.warning ? [food.warning] : [],
            ...(withFacts && food.facts ? { food_facts: food.facts } : {}),
        });
    });
    return {
        items: found, failures,
        totals: { mass_g: 0, macros: totals, micros: {}, vitamins: {}, confidence: 'confirmed', confidence_weighted: 'confirmed', is_partial: false, included_count: found.length, failed_count: failures.length },
        confidence_breakdown: { confirmed_items: found.length, partial_items: 0, estimated_items: 0, estimated_ingredients: [], estimated_share_of_micronutrients: null },
    };
}

(DEMO ? describe : describe.skip)('template in the report engine', function (): void {
    this.timeout(20000);
    let server: http.Server;
    let dir: string;
    let withFacts = true;
    let requests = 0;

    before(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gut-check-'));
        server = http.createServer((request, response) => {
            const chunks: Buffer[] = [];
            request.on('data', chunk => chunks.push(chunk));
            request.on('end', () => {
                requests += 1;
                response.setHeader('content-type', 'application/json');
                response.end(JSON.stringify(aggregate(JSON.parse(Buffer.concat(chunks).toString()).items, withFacts)));
            });
        });
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        fs.writeFileSync(path.join(dir, 'Stew.cook'), '---\ntitle: Stew <i>x</i>\nservings: 2\n---\nFry @onion{200%g}, @red onion{100%g} in @olive oil{40%g}. Add @chickpeas{200%g}. Serve with @yogurt{100%g} on @foil{1}.\n');
    });

    after(() => {
        server.close();
        fs.rmSync(dir, { recursive: true, force: true });
    });

    beforeEach(() => { withFacts = true; requests = 0; });

    async function render(name: string, text: string | undefined, mode: 'json' | 'html', servings = 2): Promise<string> {
        if (text !== undefined) {
            fs.writeFileSync(path.join(dir, name), text);
        }
        const template = path.join(dir, `${mode}.jinja`);
        fs.writeFileSync(template, buildTemplate({ fibreTarget: 25, servings, servingsKnown: true }, mode));
        const env = { ...process.env, NUTRITION_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
        return (await promisify(execFile)(DEMO as string, ['--base-path', dir, template, path.join(dir, name)], { env })).stdout;
    }

    async function check(name: string, text?: string): Promise<GutOutput> {
        const output = parseGutOutput(await render(name, text, 'json'));
        assert.ok(output);
        return output;
    }

    it('measures a recipe per serving with one request', async () => {
        const result = await check('Stew.cook');
        assert.deepStrictEqual(result, {
            kind: 'recipe', days: 1, people: 2, fibre: 15, hasFacts: true, plants: ['chickpea', 'onion'], more: false, withheld: false,
            fermented: ['yogurt'], noFibre: [], unlabelled: [], unmatched: [], refs: [], missing: [], noServings: [], matched: 5, total: 5,
        });
        assert.strictEqual(requests, 1);
    });

    it('tells blank fibre, unlabelled foods, unmatched foods and linked recipes apart', async () => {
        const result = await check('Gaps.cook', 'Mix @kale{100%g}, @jam <b>x</b>{100%g}, @onion{100%g}, @brown rice{100%g}, @mystery{1%g}. Add @./Stew{}.\n');
        assert.deepStrictEqual([result.noFibre, result.unlabelled, result.unmatched, result.refs], [['kale'], ['jam <b>x</b>'], ['mystery'], ['Stew']]);
        assert.deepStrictEqual([result.plants, result.more, result.withheld, result.matched, result.total], [['kale', 'onion', 'rice'], true, false, 4, 5]);
    });

    it('withholds below 70 % matched, and for a plan with a missing recipe', async () => {
        assert.strictEqual((await check('Few.cook', 'Mix @onion{1%g}, @kale{1%g}, @unobtanium{1%g}.\n')).withheld, true);
        assert.strictEqual((await check('Empty.cook', 'Just wait.\n')).withheld, true);
        const plan = await check('gone.menu', '== Monday ==\n\nLunch:\n- @./Stew{2%servings}\n- @./Nowhere{}\n');
        assert.deepStrictEqual([plan.withheld, plan.missing.length], [true, 1]);
    });

    it('divides a plan by its days and people, and shows the 30 mark for 7 days only', async () => {
        const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        const menu = (days: string[]) => `---\nservings: 2\n---\n${days.map(day => `== ${day} ==\n\nLunch:\n- @./Stew{2%servings}\n- @white flour{100%g}\n`).join('\n')}`;
        for (const [days, mark] of [[week.slice(0, 5), false], [week, true], [[...week.map(d => `${d} 1`), ...week.map(d => `${d} 2`)], false]] as const) {
            const result = await check('plan.menu', menu([...days]));
            assert.deepStrictEqual([result.kind, result.days, result.people], ['plan', days.length, 2]);
            assert.ok(Math.abs(result.fibre - 16.5) < 0.01, `fibre ${result.fibre}`);
            assert.deepStrictEqual(result.plants, ['chickpea', 'onion', 'wheat']);
            assert.strictEqual((await render('plan.menu', undefined, 'html')).includes('not a proven target'), mark, `${days.length} days`);
        }
    });

    it('says which plan recipes have no servings instead of a fibre figure', async () => {
        fs.writeFileSync(path.join(dir, 'Bare.cook'), 'Fry @red onion{100%g}.\n');
        const menu = '---\nservings: 2\n---\n== Day 1 ==\n\nDinner:\n- @./Bare{2%servings}\n';
        const plan = await check('Bare.menu', menu);
        assert.deepStrictEqual([plan.noServings, plan.withheld, plan.plants], [['Bare'], false, ['onion']]);
        const html = await render('Bare.menu', menu, 'html');
        assert.ok(html.includes('Fibre is not known for this plan') && html.includes('<div class="big">?</div>'));
    });

    it('names a food once however many recipes of the plan hold it, and counts every time', async () => {
        const result = await check('twice.menu', '== Monday ==\n\nLunch:\n- @unobtanium{1%g}\n- @onion{1%g}\n- @kale{1%g}\n\nDinner:\n- @unobtanium{1%g}\n- @onion{1%g}\n- @kale{1%g}\n- @yogurt{1%g}\n');
        assert.deepStrictEqual([result.unmatched, result.matched, result.total], [['unobtanium'], 5, 7]);
    });

    it('falls back to fibre when the editor drops the facts', async () => {
        withFacts = false;
        const result = await check('Stew.cook');
        assert.deepStrictEqual([result.hasFacts, result.plants.length, result.fibre, result.withheld], [false, 0, 15, false]);
        const html = await render('Stew.cook', undefined, 'html');
        assert.ok(html.includes('An older Cook Editor cannot show them'));
        assert.ok(!html.includes('<h2>Plants</h2>'));
    });

    it('prints an escaped report', async () => {
        const html = await render('Report.cook', '---\ntitle: Bowl <script>\nservings: 2\n---\nMix @jam <b>x</b>{100%g}, @brown rice{100%g}, @white flour{50%g}, @soy sauce{20%g}, @yogurt{100%g}.\n', 'html');
        assert.ok(!html.includes('<script>') && !html.includes('<b>x</b>'));
        for (const part of ['Bowl &lt;script&gt;', 'jam &lt;b&gt;x', '<h2>Grains</h2>', 'Whole:', 'Refined:', 'no live cultures left', 'How sure is this?', 'target="_blank"', 'Counted for fibre only']) {
            assert.ok(html.includes(part), part);
        }
        assert.ok(!html.includes('<h2>Fat</h2>'), 'plans only');
        // The editor keeps report table cells on one line; the evidence table needs to wrap.
        assert.match(html, /\.gutcheck td\{[^}]*white-space:normal/);
    });
});
