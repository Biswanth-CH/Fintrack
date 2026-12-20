import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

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
