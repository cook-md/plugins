# Gut Check

Shows what in a recipe or a meal plan matters for your gut, according to research: fibre, how many different plants, foods with live cultures, and whole grains. For Cook Editor.

![Gut Check badge on a recipe preview, with its hover open](https://raw.githubusercontent.com/cook-md/plugins/main/gut-check/media/screenshots/badge.png)

## What you see

A `Fibre 21 g · 18 plants` pill in the preview header: fibre per serving, or per person per day for a meal plan, and the number of different plants. Hover it for the details.

The Gut Check icon next to the shopping-list cart opens the report:

- **Fibre** against a daily target, and the foods that give most of it.
- **Different plants**. Vegetables, fruit, beans, nuts, seeds, grains, herbs, spices and mushrooms all count, each once: tomatoes and tomato paste are one plant. A plan shorter than a week is not scaled up.
- **Foods with live cultures**, such as yogurt, most cheeses and kimchi, and foods made by fermentation that no longer hold any, such as bread and soy sauce. Heating kills live cultures, and Gut Check does not know which foods you cook.
- **Whole and refined grains** by weight.
- **Fat** as a share of energy, for plans.
- **How sure is this?** What was found for each measure, how strong the evidence is, and links to the papers.

![Gut Check report for a meal plan](https://raw.githubusercontent.com/cook-md/plugins/main/gut-check/media/screenshots/report.png)

There is no overall score. No study has shown that one number can say how good a meal is for your gut.

`Gut ?` means that the figures would mislead: too few ingredients were found in the nutrition database, or a recipe of the plan is missing. `Fibre ?` means that a recipe of the plan has no `servings:`, so a serving of it is not known; the hover names it. A `+` after the number of plants means that there may be more: for a mix like "curry powder" nobody knows which plants are in it.

## Settings

**Settings → Extensions → Gut Check**:

- **Fibre Target**: grams a day. The default, 25 g, is what the European Food Safety Authority calls adequate for adults.
- **Show When Locked**: show a greyed pill when your plan does not include nutrition data.

A recipe is divided by its `servings:`. Without it, the whole recipe counts as one serving, and the hover says so. A plan uses `servings:` as the number of people and counts one day per `== Monday ==` section.

## Plans

Needs a Cook Basic or Pro plan (food data comes from the cook.md nutrition service) and a current Cook Editor. An older editor shows only the fibre.

Gut Check describes food. It is not medical advice, and it cannot tell you how your own gut is doing.

## For plugin authors

One Jinja template computes every measure once and is rendered in two modes: JSON for the badge through `cooklang.api.renderReport`, HTML for the report through `cooklang.api.openReport`. It makes one `aggregate_nutrition` call and reads `food_facts` (`plants`, `grain`, `fermented`) from each item. The research texts and links are in `src/evidence.ts`.
