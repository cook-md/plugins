import { evidenceHtml } from './evidence';

/** The values a render needs from outside the recipe. */
export interface GutSpec {
    fibreTarget: number;
    /** What a recipe is divided by: its servings at the rendered scale, or 1. Unused for plans. */
    servings: number;
    servingsKnown: boolean;
}

/** What the badge template prints. Fibre is per serving, or per person per day for a plan. */
export interface GutOutput {
    kind: 'recipe' | 'plan';
    days: number;
    people: number;
    fibre: number;
    /** False when no food carried plant data: an editor or service that does not have it. */
    hasFacts: boolean;
    plants: string[];
    /** Some foods could not be checked for plants, so there may be more. */
    more: boolean;
    /** Too little matched, or a plan recipe is missing: the figures would mislead. */
    withheld: boolean;
    /** Foods that usually hold live cultures. */
    fermented: string[];
    noFibre: string[];
    unlabelled: string[];
    unmatched: string[];
    /** Linked recipes, which the engine does not expand. */
    refs: string[];
    /** Recipes of the plan that could not be opened. */
    missing: string[];
    /** Plan recipes without `servings:`: the engine counts the whole recipe per serving, so fibre is not known. */
    noServings: string[];
    matched: number;
    total: number;
}

/**
 * Every measure is computed here, once, for the badge and the report alike. One
 * `aggregate_nutrition` call and no category checks: each of those would be a request per
 * ingredient. The day rule is the one Core Vitals and Macros use.
 */
const COMPUTE = `{%- set is_plan = plan is defined -%}
{%- set ings = plan.all_ingredients if is_plan else ingredients -%}
{%- set agg = aggregate_nutrition(ings) -%}
{%- if is_plan -%}
{%- set dns = namespace(n=0) -%}{%- for d in plan.days -%}{%- if (d.date is defined and d.date) or (d.name is defined and d.name and "day" in (d.name | lower)) -%}{%- set dns.n = dns.n + 1 -%}{%- endif -%}{%- endfor -%}
{%- set days = dns.n if dns.n > 0 else ((plan.days | length) if (plan.days | length) > 0 else 1) -%}
{%- set people = plan.servings if (plan.servings is defined and plan.servings is not none and plan.servings is number and plan.servings >= 1) else 1 -%}
{%- else -%}
{%- set days = 1 -%}
{%- set people = spec.servings -%}
{%- endif -%}
{%- set share = people * days -%}
{%- set ns = namespace(matched=0, unknown=0, facts=false, unmatched=[], unlabelled=[], nofibre=[], plants=[], foods=[]) -%}
{%- for item in agg["items"] -%}
{%- set w = namespace(placeholder=false, nonfood=false, nofibre=false) -%}
{%- for warning in (item.warnings if item.warnings is defined and item.warnings else []) -%}
{%- if warning.code == "nutrition_placeholder" -%}{%- set w.placeholder = true -%}{%- endif -%}
{%- if warning.code == "non_food" -%}{%- set w.nonfood = true -%}{%- endif -%}
{%- if warning.code == "macro_defaulted" and "fiber_g" in warning.details.fields -%}{%- set w.nofibre = true -%}{%- endif -%}
{%- endfor -%}
{%- if w.placeholder -%}{%- set ns.unknown = ns.unknown + 1 -%}{%- if item.ingredient not in ns.unmatched -%}{%- set ns.unmatched = ns.unmatched + [item.ingredient] -%}{%- endif -%}
{%- elif not w.nonfood -%}
{%- set ns.matched = ns.matched + 1 -%}
{%- if w.nofibre and item.ingredient not in ns.nofibre -%}{%- set ns.nofibre = ns.nofibre + [item.ingredient] -%}{%- endif -%}
{%- set facts = item.food_facts if (item.food_facts is defined and item.food_facts) else none -%}
{%- if facts -%}
{%- set ns.facts = true -%}
{%- for plant in facts.plants -%}{%- if plant not in ns.plants -%}{%- set ns.plants = ns.plants + [plant] -%}{%- endif -%}{%- endfor -%}
{%- elif item.ingredient not in ns.unlabelled -%}{%- set ns.unlabelled = ns.unlabelled + [item.ingredient] -%}
{%- endif -%}
{%- set ns.foods = ns.foods + [{"name": item.ingredient, "grams": item.amount.mass_g / share, "fibre": item.macros.fiber_g / share, "grain": (facts.grain if facts and facts.grain else ""), "fermented": (facts.fermented if facts and facts.fermented else "")}] -%}
{%- endif -%}
{%- endfor -%}
{%- for failure in agg.failures -%}{%- set ns.unknown = ns.unknown + 1 -%}{%- if failure.ingredient not in ns.unmatched -%}{%- set ns.unmatched = ns.unmatched + [failure.ingredient] -%}{%- endif -%}{%- endfor -%}
{#- One row per food: a plan names the same food in several recipes. -#}
{%- set merged = namespace(foods=[]) -%}
{%- for name, group in ns.foods | groupby("name") -%}
{%- set merged.foods = merged.foods + [{"name": name, "grams": group | map(attribute="grams") | sum, "fibre": group | map(attribute="fibre") | sum, "grain": group[0].grain, "fermented": group[0].fermented}] -%}
{%- endfor -%}
{%- set refs = namespace(names=[]) -%}
{%- if not is_plan -%}{%- for ing in ings -%}{%- if ing.reference -%}{%- set refs.names = refs.names + [ing.name | string] -%}{%- endif -%}{%- endfor -%}{%- endif -%}
{%- set missing = (plan.missing_recipes | map(attribute="name") | list) if is_plan else [] -%}
{%- set no_servings = plan.recipes_without_servings if (is_plan and plan.recipes_without_servings is defined) else [] -%}
{%- set total = ns.matched + ns.unknown -%}
{%- set withheld = total == 0 or (ns.matched / total) < 0.7 or (missing | length) > 0 -%}
{%- set more = (ns.unmatched | length) > 0 or (ns.unlabelled | length) > 0 or (refs.names | length) > 0 or (missing | length) > 0 -%}
{%- set m = agg.totals.macros -%}
{%- set fibre = m.fiber_g / share -%}
{%- set energy = m.protein_g * 4 + m.carb_g * 4 + m.fat_g * 9 -%}
{%- set fat_share = (m.fat_g * 9 / energy * 100) if energy > 0 else 0 -%}`;

const JSON_OUTPUT = `{{ {"kind": "plan" if is_plan else "recipe", "days": days, "people": people, "fibre": fibre, "hasFacts": ns.facts, "plants": ns.plants | sort, "more": more, "withheld": withheld, "fermented": merged.foods | selectattr("fermented", "equalto", "live") | map(attribute="name") | list, "noFibre": ns.nofibre, "unlabelled": ns.unlabelled, "unmatched": ns.unmatched, "refs": refs.names, "missing": missing, "noServings": no_servings, "matched": ns.matched, "total": total} | tojson }}`;

/** Every printed name is escaped; the editor also strips scripts from the result. */
const HTML_OUTPUT = `{%- macro grams(value) -%}{{ value | round | int if value >= 10 else value | round(1) }} g{%- endmacro -%}
{%- macro names(list) -%}{%- for name in list -%}{{ name | escape }}{{ ", " if not loop.last else "" }}{%- endfor -%}{%- endmacro -%}
{%- macro food_list(foods) -%}<ul>{%- for food in foods %}<li>{{ food.name | escape }} <span class="muted">{{ grams(food.grams) }}</span></li>{%- endfor %}</ul>{%- endmacro -%}
{%- set per = "per person per day" if is_plan else ("per serving" if spec.servingsKnown else "for the whole recipe") -%}
{%- set live = merged.foods | selectattr("fermented", "equalto", "live") | list -%}
{%- set inactive = merged.foods | selectattr("fermented", "equalto", "inactive") | list -%}
{%- set whole = merged.foods | selectattr("grain", "equalto", "whole") | list -%}
{%- set mixed = merged.foods | selectattr("grain", "equalto", "mixed") | list -%}
{%- set refined = merged.foods | selectattr("grain", "equalto", "refined") | list %}
<section class="gutcheck">
<style>
.gutcheck{color:var(--theia-foreground);max-width:820px;line-height:1.5}
.gutcheck h1{font-size:1.5em;margin:0 0 .2em}
.gutcheck h2{font-size:1.15em;margin:1.6em 0 .4em}
.gutcheck .muted{color:var(--theia-descriptionForeground)}
.gutcheck .big{font-size:1.6em;font-weight:600}
.gutcheck .notice{border-left:4px solid var(--theia-charts-yellow);padding:6px 10px;margin:1em 0;background:var(--theia-editorWidget-background)}
.gutcheck .tiles{display:flex;gap:12px;flex-wrap:wrap;margin:1em 0}
.gutcheck .tile{border:1px solid var(--theia-editorWidget-border);border-radius:8px;padding:10px 14px;min-width:160px}
.gutcheck .chips span{display:inline-block;border:1px solid var(--theia-editorWidget-border);border-radius:12px;padding:1px 10px;margin:0 6px 6px 0}
.gutcheck table{border-collapse:collapse;width:100%;color:inherit;font:inherit}
.gutcheck th,.gutcheck td{padding:4px 8px;text-align:left;border-bottom:1px solid var(--theia-editorWidget-border);vertical-align:top;white-space:normal}
.gutcheck th:first-child,.gutcheck td:first-child{width:18%}
.gutcheck th:nth-child(2),.gutcheck td:nth-child(2){width:22%}
.gutcheck ul{margin:.3em 0 .6em 1.2em;padding:0}
.gutcheck a{color:var(--theia-textLink-foreground)}
</style>
<h1>Gut Check{% if metadata is defined and metadata.title is defined and metadata.title %} · {{ metadata.title | escape }}{% endif %}</h1>
<p class="muted">{% if is_plan %}{{ days }} day{{ "s" if days != 1 else "" }} · {{ people }} {{ "person" if people == 1 else "people" }}. Only what is written in the plan is counted, not snacks and drinks outside it.{% elif spec.servingsKnown %}Per serving ({{ people }} serving{{ "s" if people != 1 else "" }}).{% else %}No servings in the frontmatter, so this is the whole recipe.{% endif %} It describes the food, not your gut, and is not medical advice.</p>
{%- if withheld %}
<div class="notice"><strong>Too much is missing for a fair picture.</strong> {{ ns.matched }} of {{ total }} ingredients were found{% if (missing | length) > 0 %}, and {{ missing | length }} recipe{{ "s" if (missing | length) != 1 else "" }} in the plan could not be opened{% endif %}. The figures below are too low.</div>
{%- endif %}
{%- if no_servings %}
<div class="notice"><strong>Fibre is not known for this plan.</strong> These recipes have no <code>servings:</code>, so each serving counts as the whole recipe: {{ names(no_servings) }}. Add <code>servings:</code> to them. Until then the amounts below are too high; the plants are right.</div>
{%- endif %}
{%- if not ns.facts and ns.matched > 0 %}
<div class="notice">No plants, fermented foods or grains are known for these foods. An older Cook Editor cannot show them: update it to see them.</div>
{%- endif %}
<div class="tiles">
<div class="tile"><div class="muted">Fibre {{ per }}</div><div class="big">{{ "?" if no_servings else grams(fibre) }}</div></div>
{%- if ns.facts %}
<div class="tile"><div class="muted">Different plants</div><div class="big">{{ ns.plants | length }}{{ "+" if more else "" }}</div></div>
<div class="tile"><div class="muted">Foods with live cultures</div><div class="big">{{ live | length }}</div></div>
{%- endif %}
</div>
<h2>Fibre</h2>
<p>{% if no_servings %}Not known, see above.{% else %}{{ grams(fibre) }} {{ per }}.{% endif %} {% if is_plan %}Your target is {{ spec.fibreTarget }} g a day.{% else %}For comparison, your target for a whole day is {{ spec.fibreTarget }} g.{% endif %}</p>
{%- set sources = (merged.foods | sort(attribute="fibre", reverse=true))[:5] | selectattr("fibre", "ge", 0.1) | list %}
{%- if sources and not no_servings %}<ul>{% for food in sources %}<li>{{ food.name | escape }} <span class="muted">{{ grams(food.fibre) }}</span></li>{% endfor %}</ul>{% endif %}
{%- if ns.nofibre %}<p class="muted">Fibre not known, so not counted: {{ names(ns.nofibre) }}.</p>{% endif %}
{%- if ns.facts %}
<h2>Plants</h2>
<p>{{ ns.plants | length }}{{ " or more" if more else "" }} different plants, including herbs, spices and mushrooms.{% if is_plan and days == 7 %} In one survey, people who ate more than 30 kinds a week had more varied gut bacteria. That was the top answer on the form, not a proven target.{% endif %}</p>
<p class="chips">{% for plant in ns.plants | sort %}<span>{{ plant | escape }}</span>{% endfor %}</p>
<h2>Fermented foods</h2>
{%- if live %}<p>Usually hold live cultures, {{ per }}:</p>{{ food_list(live) }}{% endif %}
{%- if inactive %}<p>Made by fermentation, with no live cultures left:</p>{{ food_list(inactive) }}{% endif %}
{%- if not live and not inactive %}<p>None found.</p>{% endif %}
<p class="muted">Heating kills live cultures. Gut Check does not know whether a food is cooked in this recipe.</p>
{%- if whole or mixed or refined %}
<h2>Grains</h2>
{%- if whole %}<p>Whole:</p>{{ food_list(whole) }}{% endif %}
{%- if mixed %}<p>Part whole:</p>{{ food_list(mixed) }}{% endif %}
{%- if refined %}<p>Refined:</p>{{ food_list(refined) }}{% endif %}
<p class="muted">Grams as written in the recipe, {{ per }}. Dry and cooked grains weigh differently, so the lists are not compared.</p>
{%- endif %}
{%- endif %}
{%- if is_plan %}
<h2>Fat</h2>
<p>{{ fat_share | round | int }}% of the energy in this plan comes from fat.</p>
{%- endif %}
${evidenceHtml()}
{%- if ns.unmatched or ns.unlabelled or refs.names or missing %}
<h2>Not checked</h2>
<ul>
{%- if ns.unmatched %}<li>Not in the food data: {{ names(ns.unmatched) }}</li>{% endif %}
{%- if ns.facts and ns.unlabelled %}<li>Counted for fibre only: {{ names(ns.unlabelled) }}</li>{% endif %}
{%- if refs.names %}<li>Linked recipes, not included: {{ names(refs.names) }}</li>{% endif %}
{%- if missing %}<li>Recipes that could not be opened: {{ names(missing) }}</li>{% endif %}
</ul>
{%- endif %}
</section>`;

/** The template for the badge (`json`) or the report tab (`html`). */
export function buildTemplate(spec: GutSpec, mode: 'json' | 'html'): string {
    // Numbers and a boolean only, so the JSON is also a valid Jinja literal.
    return `{%- set spec = ${JSON.stringify(spec)} -%}\n${COMPUTE}\n${mode === 'json' ? JSON_OUTPUT : HTML_OUTPUT}`;
}

function isCount(value: unknown, min: number): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= min;
}

function isNames(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(name => typeof name === 'string');
}

/** Validates the badge template's output; undefined when it is not a Gut Check payload. */
export function parseGutOutput(output: string): GutOutput | undefined {
    let data: Record<string, unknown>;
    try {
        data = JSON.parse(output);
    } catch {
        return undefined;
    }
    if (typeof data !== 'object' || data === null) {
        return undefined;
    }
    const valid = (data.kind === 'recipe' || data.kind === 'plan')
        && isCount(data.days, 1) && isCount(data.people, 0) && isCount(data.fibre, 0)
        && isCount(data.matched, 0) && isCount(data.total, 0)
        && [data.hasFacts, data.more, data.withheld].every(flag => typeof flag === 'boolean')
        && [data.plants, data.fermented, data.noFibre, data.unlabelled, data.unmatched, data.refs, data.missing, data.noServings].every(isNames);
    return valid ? data as unknown as GutOutput : undefined;
}
