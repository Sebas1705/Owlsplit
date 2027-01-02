import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../../hosting/', import.meta.url);
const worker = readFileSync(new URL('app-sw.js', root), 'utf8');
const shell = worker.match(/const SHELL\s*=\s*\[([\s\S]*?)\];/)[1];
const paths = new Set([...shell.matchAll(/['"](\/[^'"]+)['"]/g)].map(match => match[1]));

test('the offline shell includes all app modules', () => {
  function visit(path) {
    for (const entry of readdirSync(new URL(path.slice(1), root), { withFileTypes: true })) {
      const file = path + entry.name;
      if (entry.isDirectory()) visit(file + '/');
      else assert.ok(paths.has(file), file);
    }
  }
  visit('/js/app/');
});

test('each local shell entry exists on Hosting', () => {
  assert.ok(paths.has('/app'));
  for (const path of paths) {
    const file = path === '/app' ? 'app.html' : path.slice(1);
    assert.ok(statSync(new URL(file, root)).isFile(), path);
  }
});
