import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildIconSnippet, iconNames, snippetPath } from '../scripts/build-icons.mjs';

const themeRoot = resolve(import.meta.dirname, '..');
const read = (folder) =>
  readdirSync(resolve(themeRoot, folder))
    .filter((file) => /\.(liquid|json)$/.test(file))
    .map((file) => readFileSync(resolve(themeRoot, folder, file), 'utf8'));

// The choices of every schema setting with the id icon, in blocks and sections, nested blocks included.
function iconChoices(sources) {
  const choices = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (node.id === 'icon' && Array.isArray(node.options)) choices.push(...node.options.map((option) => option.value));
    Object.values(node).forEach(visit);
  };
  for (const source of sources) {
    const schema = source.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/);
    if (schema) visit(JSON.parse(schema[1]));
  }
  return choices;
}

// Icon names the theme passes literally: render arguments, assigns, the choices of icon settings and template
// settings. An unknown name renders an empty icon instead of failing, so this is the only check for it.
function namesInUse() {
  const schemaSources = [...read('blocks'), ...read('sections')];
  const sources = [...schemaSources, ...read('snippets'), ...read('templates')].join('\n');
  const patterns = [
    /\bicon(?:_name)?: '([a-z0-9-]+)'/g,
    /assign icon(?:_name)? = '([a-z0-9-]+)'/g,
    /"icon": "([a-z0-9-]+)"/g,
  ];
  const names = new Set(patterns.flatMap((pattern) => [...sources.matchAll(pattern)].map((match) => match[1])));
  for (const name of iconChoices(schemaSources)) names.add(name);
  return [...names].sort();
}

describe('ui-icon', () => {
  it('matches what icons:build generates from scripts/icons.json', () => {
    expect(readFileSync(snippetPath, 'utf8')).toBe(buildIconSnippet());
  });

  it('includes every icon the theme names', () => {
    expect(namesInUse().filter((name) => !iconNames.includes(name))).toEqual([]);
  });
});
