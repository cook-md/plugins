import { badgeFor, errorBadge, lockedBadge } from './badge';
import { CooklangApi, PillBadge, PreviewOutletContext } from './cooklang-api';
import { GutOutput, buildTemplate, parseGutOutput } from './gut-template';
import { parseServings } from './servings';
import { GutCheckSettings } from './settings';

/** Reads a document's current text (unsaved edits included); undefined when it cannot be read. */
export type ReadText = (uri: string) => Promise<string | undefined>;

/** Whether a value is the version 1 context the editor passes to badge outlet commands. */
export function isPreviewContext(value: unknown): value is PreviewOutletContext {
    const context = value as PreviewOutletContext;
    return typeof value === 'object' && value !== null
        && context.version === 1 && typeof context.uri === 'string' && typeof context.path === 'string'
        && typeof context.scale === 'number';
}

/** Whether a URI string names a `.menu` plan (the badge outlets pass no other hint). */
export function isMenuUri(uri: string): boolean {
    return /\.menu$/i.test(uri.replace(/[?#].*$/, ''));
}

/** Backs `cooklang.gutcheck.provideBadge` (outlets `cooklang/recipePreview/badge` and `cooklang/menuPreview/badge`). */
export class GutCheckBadgeProvider {

    static readonly CACHE_SIZE = 20;

    protected readonly logged = new Set<string>();
    /**
     * Recipe results keyed by `[uri, scale, text]`, least recently used first, so that a settings
     * change or a repeated refresh costs no request. Plans are not kept: they also depend on the
     * recipes they name, which the menu text does not hold.
     */
    protected readonly cache = new Map<string, GutOutput>();

    constructor(
        protected readonly api: CooklangApi,
        protected readonly log: (message: string) => void,
        protected readonly settings: () => GutCheckSettings,
        protected readonly readText: ReadText,
    ) { }

    /** The badge for a preview context, or undefined for no badge. */
    async provide(context: unknown): Promise<PillBadge | undefined> {
        if (!isPreviewContext(context)) {
            return undefined;
        }
        const settings = this.settings();
        // The cook.md plan feature the nutrition service itself enforces (Cook Basic and Pro).
        if (!await this.api.hasFeature('nutrition_api')) {
            return lockedBadge(settings.showWhenLocked);
        }
        try {
            return await this.build(context, settings);
        } catch (error) {
            return this.failed('error', error instanceof Error ? error.message : String(error));
        }
    }

    protected async build(context: PreviewOutletContext, settings: GutCheckSettings): Promise<PillBadge | undefined> {
        const isMenu = isMenuUri(context.uri);
        // A plan's figures are per person per day, whatever the scale; a recipe's servings grow with it.
        const scale = !isMenu && Number.isFinite(context.scale) && context.scale > 0 ? context.scale : 1;
        const text = isMenu ? undefined : await this.readText(context.uri);
        const servings = text === undefined ? undefined : parseServings(text);
        const servingsKnown = isMenu || servings !== undefined;
        const key = text === undefined ? undefined : JSON.stringify([context.uri, scale, text]);

        let output = key === undefined ? undefined : this.recall(key);
        if (!output) {
            const template = buildTemplate({ fibreTarget: settings.fibreTarget, servings: servings === undefined ? 1 : servings * scale, servingsKnown }, 'json');
            const result = await this.api.renderReport({ uri: context.uri, template, scale });
            if (!result.ok) {
                // The cached subscription said yes but the service disagreed (expired sign-in, lapsed plan).
                if (result.reason === 'unauthenticated' || result.reason === 'forbidden') {
                    this.logOnce(result.reason, result.message);
                    return lockedBadge(settings.showWhenLocked);
                }
                return this.failed(result.reason, result.message);
            }
            output = parseGutOutput(result.output);
            if (!output || output.kind !== (isMenu ? 'plan' : 'recipe')) {
                return this.failed('output', 'unexpected template output');
            }
            // Few matches may be a partial outage: do not keep it, so that the next refresh asks again.
            if (key !== undefined && !output.withheld) {
                this.remember(key, output);
            }
        }
        this.logged.clear();
        return badgeFor(output, settings.fibreTarget, servingsKnown);
    }

    /** Forgets every kept result, e.g. after the nutrition service URL changed. */
    clearCache(): void {
        this.cache.clear();
    }

    protected recall(key: string): GutOutput | undefined {
        const output = this.cache.get(key);
        if (output) {
            this.cache.delete(key);
            this.cache.set(key, output);
        }
        return output;
    }

    protected remember(key: string, output: GutOutput): void {
        this.cache.set(key, output);
        if (this.cache.size > GutCheckBadgeProvider.CACHE_SIZE) {
            this.cache.delete(this.cache.keys().next().value as string);
        }
    }

    protected failed(reason: string, message: string): PillBadge {
        this.logOnce(reason, message);
        return errorBadge(reason, message);
    }

    protected logOnce(reason: string, message: string): void {
        if (!this.logged.has(reason)) {
            this.logged.add(reason);
            this.log(`Gut Check unavailable (${reason}): ${message}`);
        }
    }
}
