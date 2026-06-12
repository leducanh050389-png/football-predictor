import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function unquote(value) {
  const s = String(value || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function parseDotEnv(content) {
  const out = {};
  for (const line of String(content || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const clean = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eq = clean.indexOf('=');
    if (eq <= 0) continue;
    const key = clean.slice(0, eq).trim();
    const value = unquote(clean.slice(eq + 1));
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out[key] = value;
  }
  return out;
}

function defaultEnvPaths() {
  const cwd = typeof process !== 'undefined' ? process.cwd() : SKILL_ROOT;
  const paths = [
    resolve(cwd, '.env'),
    resolve(cwd, '.env.local'),
    resolve(SKILL_ROOT, '.env'),
    resolve(SKILL_ROOT, '.env.local')
  ];
  return [...new Set(paths)];
}

function loadDotEnv(paths = defaultEnvPaths()) {
  const loaded = [];
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const values = parseDotEnv(readFileSync(path, 'utf8'));
    for (const [key, value] of Object.entries(values)) {
      if (typeof process !== 'undefined' && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    loaded.push(path);
  }
  return loaded;
}

function getTavilyApiKey(explicitKey = '') {
  const explicit = String(explicitKey || '').trim();
  if (explicit) return { key: explicit, source: 'cli' };
  const loadedFiles = loadDotEnv();
  const envKey = typeof process !== 'undefined' ? String(process.env.TAVILY_API_KEY || '').trim() : '';
  if (envKey) {
    return {
      key: envKey,
      source: loadedFiles.length ? 'env-file-or-process' : 'process-env',
      loadedFiles
    };
  }
  return { key: '', source: 'missing', loadedFiles };
}

function maskSecret(value) {
  const s = String(value || '');
  if (!s) return '';
  if (s.length <= 8) return '*'.repeat(s.length);
  return `${s.slice(0, 6)}${'*'.repeat(Math.max(4, s.length - 10))}${s.slice(-4)}`;
}

export { SKILL_ROOT, defaultEnvPaths, getTavilyApiKey, loadDotEnv, maskSecret, parseDotEnv };

