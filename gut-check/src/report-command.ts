import { CooklangApi } from './cooklang-api';
import { buildTemplate } from './gut-template';
import { ReadText, isMenuUri, isPreviewContext } from './provider';
import { parseServings } from './servings';
import { GutCheckSettings } from './settings';

/** Tab title of the report; `cooklang.api.openReport` reuses the tab for the same uri and label. */
export const REPORT_LABEL = 'Gut Check';

function isCooklangUri(uri: string): boolean {
    return /\.(cook|menu)$/i.test(uri.replace(/[?#].*$/, ''));
}

/**
 * The recipe or menu URI a `cooklang.gutcheck.openReport` invocation refers to:
 * the preview toolbars pass a `PreviewOutletContext`, `editor/title` passes the
 * resource `Uri`, the palette passes nothing (use the active editor). Undefined
 * when none of them names a `.cook` or `.menu`.
 */
export function uriFromArgument(argument: unknown, activeEditorUri: string | undefined): string | undefined {
    if (isPreviewContext(argument)) {
        return argument.uri;
    }
    if (typeof argument === 'object' && argument !== null) {
        const candidate = argument as { scheme?: unknown; toString?: unknown };
        if (typeof candidate.scheme === 'string' && typeof candidate.toString === 'function') {
            const uri = String(candidate.toString());
            return isCooklangUri(uri) ? uri : undefined;
        }
    }
    return activeEditorUri !== undefined && isCooklangUri(activeEditorUri) ? activeEditorUri : undefined;
}

/** Backs `cooklang.gutcheck.openReport`. */
export class OpenReportCommand {

    constructor(
        protected readonly api: CooklangApi,
        protected readonly settings: () => GutCheckSettings,
        protected readonly readText: ReadText,
    ) { }

    /** Opens the report tab; false when the editor lacks `cooklang.api.openReport`. */
    async open(uri: string): Promise<boolean> {
        const isMenu = isMenuUri(uri);
        const servings = isMenu ? undefined : parseServings(await this.readText(uri) ?? '');
        const spec = { fibreTarget: this.settings().fibreTarget, servings: servings ?? 1, servingsKnown: isMenu || servings !== undefined };
        const template = buildTemplate(spec, 'html');
        return this.api.openReport({ uri, template, label: REPORT_LABEL, outputFormat: 'html', scale: 1 });
    }
}
