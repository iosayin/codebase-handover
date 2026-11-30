// Programmatic API. The CLI in bin/ is a thin wrapper around these functions.
export { scanRepo, classify, detectLanguage, makeIgnore, inventoryMarkdown, summarize } from './scan.mjs';
export { planSkeleton, parseSections, checkPlan, sectionFiles } from './plan.mjs';
export { checkCoverage, chapterSection, mentionsPath } from './coverage.mjs';
export { extractCitations, verifyCitations, identifierFrom, citationsFailed } from './citations.mjs';
export { scanText, scanDocs, mask } from './privacy.mjs';
export { renderMarkdown, renderInline, escapeHtml } from './markdown.mjs';
export { buildHtml } from './build.mjs';
export { run } from './cli.mjs';
