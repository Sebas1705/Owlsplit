// The committed documents are the ones model.js builds now; the Kotlin test decodes that file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FILE, render } from '../fixtures.mjs';

test('fixtures/web-docs.json is up to date (node firebase/web-test/fixtures.mjs)', () => {
  assert.equal(readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n'), render());
});
