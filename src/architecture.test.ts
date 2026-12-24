import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { accentStylesheet, DEFAULT_ACCENT } from './utils/themeColor';

/**
 * Architecture guard rails: UI → hooks → store → services/cloud → Supabase.
 * Fails the test run if a component or page reaches Supabase directly, if `any` creeps in,
 * or if GymTrack-specific code is imported.
 */

const SRC = join(process.cwd(), 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts') ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({ path: relative(SRC, path).split(sep).join('/'), text: readFileSync(path, 'utf8') }));

describe('architecture', () => {
  it('scans the real source tree', () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it('only src/services/cloud (and the client module itself) touch Supabase', () => {
    const offenders = files
      .filter(({ path }) => !path.startsWith('services/cloud/') && path !== 'lib/supabaseClient.ts')
      .filter(({ text }) => /from ['"]@supabase\/supabase-js['"]|supabaseClient['"]|getSupabase\(/.test(text))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it('uses no `any` type', () => {
    const offenders = files.filter(({ text }) => /(:\s*any\b|as any\b|<any>|any\[\])/.test(text)).map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it('carries no GymTrack-specific modules or storage keys', () => {
    const offenders = files.filter(({ text }) => /gymtrack-|types\/gym|exerciseLibrary|workout|gym_profiles/i.test(text)).map(({ path }) => path);
    expect(offenders).toEqual([]);
  });
});

describe('default theme', () => {
  it('the default theme in tokens.css is Sky, shade for shade', () => {
    const tokens = readFileSync(join(SRC, 'styles', 'tokens.css'), 'utf8').toLowerCase().replace(/\s+/g, '');
    const [dark = '', light = ''] = accentStylesheet(DEFAULT_ACCENT).toLowerCase().replace(/\s+/g, '').split("html:root[data-color-scheme='light']");
    const [darkTokens = '', lightTokens = ''] = tokens.split("html[data-color-scheme='light']{color-scheme");
    for (const [css, block] of [[dark, darkTokens], [light, lightTokens]] as const) for (const each of css.match(/--color-[a-z-]+:[^;]+;/g) ?? []) expect(block).toContain(each);
    for (const each of light.match(/--hero-[a-z-]+:[^;]+;/g) ?? []) expect(tokens).toContain(each);
  });
});
