import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const theme = resolve(import.meta.dirname, '..');
const files = (pattern) => globSync(pattern, { cwd: theme }).map((file) => file.replaceAll('\\', '/')).toSorted();
const read = (file) => readFileSync(resolve(theme, file), 'utf8');
// Shopify writes a comment above a template's JSON.
const json = (file) => JSON.parse(read(file).replace(/^\s*\/\*[\s\S]*?\*\//, ''));

// Templates and section groups by the name stories use: `index`, `page.about`, `metaobject/size_chart`, `header-group`.
const layouts = Object.fromEntries(
  [...files('templates/**/*.json'), ...files('sections/*.json')].map((file) => [
    file.replace(/^(templates|sections)\//, '').replace(/\.json$/, ''),
    json(file),
  ]),
);
const templates = Object.keys(layouts).filter((name) => !name.endsWith('-group'));

const stories = files('stories/**/*.stories.js').map(read).join('\n');
const calls = (pattern) => [...stories.matchAll(pattern)].map((match) => match.slice(1));

// The section a `templateSection(name, key)` call renders: the one with that key, or the only one of that type.
const sectionType = (name, key) => layouts[name]?.sections[key]?.type ?? key;

const fromTemplates = new Set(calls(/\btemplateSection\(\s*'([^']+)',\s*'([^']+)'/g).map(([name, key]) => sectionType(name, key)));
// `snippet()` and `renderLiquid()` render a section too, since snippets and sections share one name space in stories.
const rendered = new Set([...fromTemplates, ...calls(/\b(?:section|snippet|renderLiquid)\(\s*'([^']+)'/g).map(([name]) => name)]);
const pages = new Set(calls(/\btemplatePage\(\s*'([^']+)'/g).map(([name]) => name));

// Storybook shows every section, and each section the store's templates use as a template sets it up, so a story can't
// drift from what the theme editor saved.
describe('stories', () => {
  it.each(files('sections/*.liquid').map((file) => file.slice('sections/'.length, -'.liquid'.length)))('section %s has a story', (name) => {
    expect(rendered.has(name)).toBe(true);
  });

  const used = [...new Set(Object.values(layouts).flatMap((layout) => Object.values(layout.sections).map((entry) => entry.type)))].toSorted();
  it.each(used)('section %s has a story set up from a template', (type) => {
    expect(fromTemplates.has(type)).toBe(true);
  });

  it.each(templates)('template %s has a page story', (name) => {
    expect(pages.has(name)).toBe(true);
  });
});
