import * as assert from 'assert';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { buildCheckSpec } from './check-spec';
import { readSettings } from './settings';
import { Verdict, evaluate } from './verdict';
import { TemplateMode, buildTemplate, parseVitalsOutput } from './vitals-template';

/**
 * Runs the template through the real report engine against a stub nutrition service, where every
 * food holds 10 g of protein per 100 g. Needs the `cook-nutrition-demo` binary of
 * cook-md/cooklang-reports-nutrition:
 *
 *     cargo build -p cook-nutrition-demo
 *     COOK_NUTRITION_DEMO=…/target/debug/cook-nutrition-demo npm test
 */
const DEMO = process.env.COOK_NUTRITION_DEMO;

function aggregate(items: Array<{ ingredient: string; amount: number }>): object {
    const macrosFor = (grams: number) => ({ kcal: grams, protein_g: grams / 10, fat_g: grams / 10, carb_g: grams / 10, fiber_g: 0, sugar_g: 0, sat_fat_g: 0 });
    const mass = items.reduce((sum, item) => sum + Number(item.amount), 0);
    return {
        items: items.map(item => ({
            ingredient: item.ingredient, preparation: 'raw', amount: { value: item.amount, unit: 'g', mass_g: Number(item.amount) },
            macros: macrosFor(Number(item.amount)), micros: {}, vitamins: {}, source: 'usda', confidence: 'confirmed', warnings: [],
        })),
        failures: [],
        totals: { mass_g: mass, macros: macrosFor(mass), micros: {}, vitamins: {}, confidence: 'confirmed', confidence_weighted: 'confirmed', is_partial: false, included_count: items.length, failed_count: 0 },
        confidence_breakdown: { confirmed_items: items.length, partial_items: 0, estimated_items: 0, estimated_ingredients: [], estimated_share_of_micronutrients: null },
    };
}

(DEMO ? describe : describe.skip)('template in the report engine', function (): void {
    this.timeout(20000);
    let server: http.Server;
    let dir: string;

    before(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'corevitals-'));
        server = http.createServer((request, response) => {
            const chunks: Buffer[] = [];
            request.on('data', chunk => chunks.push(chunk));
            request.on('end', () => {
                response.setHeader('content-type', 'application/json');
                // Daily values are a separate GET with no body.
                response.end(JSON.stringify(request.url?.startsWith('/reference-intakes')
                    ? { fda: { kcal: 2000, fiber_g: 28 } }
                    : aggregate(JSON.parse(Buffer.concat(chunks).toString()).items)));
            });
        });
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        fs.writeFileSync(path.join(dir, 'Stew.cook'), '---\nservings: 4\n---\nFry @onion{400%g}.\n');
        fs.writeFileSync(path.join(dir, 'Bare.cook'), 'Fry @onion{400%g}.\n');
    });

    after(() => {
        server.close();
        fs.rmSync(dir, { recursive: true, force: true });
    });

    /** Renders a one-day plan for two with these recipe references. */
    async function render(references: string[], template: string): Promise<string> {
        const menu = path.join(dir, 'plan.menu');
        fs.writeFileSync(menu, `---\nservings: 2\n---\n== Day 1 ==\n\nDinner:\n${references.map(reference => `- @./${reference}\n`).join('')}`);
        const file = path.join(dir, 'template.jinja');
        fs.writeFileSync(file, template);
        const env = { ...process.env, NUTRITION_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
        return (await promisify(execFile)(DEMO as string, ['--base-path', dir, file, menu], { env })).stdout;
    }

    const template = (mode: TemplateMode): string => buildTemplate(buildCheckSpec(readSettings(() => undefined), 1), mode);

    async function judge(...references: string[]): Promise<Verdict> {
        const output = parseVitalsOutput(await render(references, template('json')));
        assert.ok(output);
        return evaluate(output, { mealsPerDay: 3, servingsKnown: true });
    }

    it('judges a plan whose recipes have servings, or are asked for by a plain multiplier', async () => {
        assert.strictEqual((await judge('Stew{2%servings}')).withheld, undefined);
        assert.strictEqual((await judge('Bare{2}')).withheld, undefined);
        const html = await render(['Stew{2%servings}'], template('html'));
        assert.ok(html.includes('Targets met') && !html.includes('Verdict withheld'));
    });

    it('withholds the verdict and names a recipe asked for by servings that has none', async () => {
        const verdict = await judge('Stew{2%servings}', 'Bare{2%servings}');
        assert.deepStrictEqual([verdict.withheld, verdict.noServings], ['noServings', ['Bare']]);
        const html = await render(['Stew{2%servings}', 'Bare{2%servings}'], template('html'));
        assert.ok(html.includes('Verdict withheld') && html.includes('so each serving counts as the whole recipe: Bare.'), html.slice(0, 4000));
        assert.ok(html.includes('The figures below are too high.') && !html.includes('Targets met'));
    });
});
