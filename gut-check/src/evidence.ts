/** What research says about each measure. The one place for evidence texts and links. */
export interface Evidence {
    measure: string;
    strength: string;
    finding: string;
    limits: string;
    papers: ReadonlyArray<{ name: string; url: string }>;
}

/** Shown above the table. */
export const EVIDENCE_INTRO = 'Research on food and gut bacteria is young. A 2026 review of 80 diet trials rated the certainty of its results as low or very low.';
export const EVIDENCE_INTRO_PAPER = { name: 'Aslam 2026', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12781466/' };

export const EVIDENCE: readonly Evidence[] = [
    {
        measure: 'Fibre',
        strength: 'Moderate for health, limited for gut bacteria',
        finding: 'The risk of several common diseases was lower at 25 to 29 g a day than below it. In 64 trials, more fibre meant more Bifidobacterium and Lactobacillus.',
        limits: 'Most of those trials used fibre supplements. The 10 that used food, mostly cereals, showed no clear effect on these bacteria. More fibre did not make gut bacteria more varied.',
        papers: [
            { name: 'Reynolds 2019', url: 'https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(18)31809-9' },
            { name: 'EFSA 2010', url: 'https://efsa.onlinelibrary.wiley.com/doi/10.2903/j.efsa.2010.1462' },
            { name: 'So 2018', url: 'https://ajcn.nutrition.org/article/S0002-9165(22)02872-6/fulltext' },
        ],
    },
    {
        measure: 'Different plants',
        strength: 'Observational',
        finding: 'People who ate more than 30 kinds of plants a week had more varied gut bacteria than people who ate fewer than 10.',
        limits: 'The number of plants comes from one survey question, answered by volunteers. It cannot show that the plants were the cause.',
        papers: [{ name: 'McDonald 2018', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5954204/' }],
    },
    {
        measure: 'Fermented foods',
        strength: 'Early, one small trial',
        finding: 'People who went from 0.4 to 6.3 servings a day had more varied gut bacteria and fewer signs of inflammation.',
        limits: '18 people in each group and no control group. The main result the trial was set up to test showed no effect.',
        papers: [
            { name: 'Wastyk 2021', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9020749/' },
            { name: 'Marco 2021', url: 'https://www.nature.com/articles/s41575-020-00390-5' },
        ],
    },
    {
        measure: 'Whole and refined grains',
        strength: 'Mixed',
        finding: 'In a 6-week trial with 81 people, whole grains had a modest effect on gut bacteria.',
        limits: 'A trial with 50 people found no significant change in gut bacteria, though weight and signs of inflammation went down.',
        papers: [
            { name: 'Vanegas 2017', url: 'https://ajcn.nutrition.org/article/S0002-9165(22)04800-6/fulltext' },
            { name: 'Roager 2019', url: 'https://gut.bmj.com/content/68/1/83' },
        ],
    },
    {
        measure: 'Fat',
        strength: 'One trial',
        finding: 'Over 6 months, a diet with 40% of its energy from fat left less of some useful bacteria than one with 20%.',
        limits: 'The extra fat was soybean oil in place of white rice and flour, and the groups lost different amounts of weight. It sets no limit for a home-cooked plan.',
        papers: [{ name: 'Wan 2019', url: 'https://gut.bmj.com/content/68/8/1417' }],
    },
];

/** `target` makes the editor open the page in the browser; editors that strip it leave a dead link. */
function link(paper: { name: string; url: string }): string {
    return `<a href="${paper.url}" target="_blank" rel="noopener">${paper.name}</a>`;
}

/** The report's evidence section. Constants only, so nothing needs escaping. */
export function evidenceHtml(): string {
    const rows = EVIDENCE.map(e => `<tr><td>${e.measure}</td><td>${e.strength}</td><td>${e.finding} ${e.limits} <span class="muted">${e.papers.map(link).join(', ')}</span></td></tr>`);
    return [
        '<h2>How sure is this?</h2>',
        `<p>${EVIDENCE_INTRO} <span class="muted">${link(EVIDENCE_INTRO_PAPER)}</span></p>`,
        '<table><tr><th>Measure</th><th>Evidence</th><th>What was found</th></tr>',
        ...rows,
        '</table>',
    ].join('\n');
}
