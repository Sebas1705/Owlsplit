// The documents the web app writes, as JSON, so the apps' own DTOs can be checked against them
// (data/remote WebDocumentsTest.kt). The server timestamp is null, as a pending one reads.
// Regenerate after changing model.js: node firebase/web-test/fixtures.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as model from '../hosting/js/app/model.js';

export const FILE = new URL('../rules-test/fixtures/web-docs.json', import.meta.url);

const f = { serverTimestamp: () => null };
const NOW = 1_800_000_000_000;

export function webDocuments() {
  const group = {
    ...model.groupDoc(f, 'ana', { name: 'Ibiza', icon: 'plane', accent: 'BLUE', baseCurrency: 'EUR' }, 'm1', NOW),
    inviteCode: 'ABCD2345',
  };
  const member = model.memberDoc(f, 'ana', { name: 'Ana', userUid: 'ana', sortKey: 0 });
  const expenseInput = {
    title: 'Dinner', category: 'FOOD', date: '2027-01-01', currency: 'USD', amountMinor: 3000, fxRateScaled: 923_456_789,
    payers: { m1: 2000, m2: 1000 }, splitType: 'PERCENT', splitValues: { m1: 2500, m2: 7500 }, note: 'Harbour',
  };
  const expense = model.expenseDoc(f, 'ana', expenseInput, 'm1', null, NOW);
  const edited = model.expenseDoc(f, 'ana', { ...expenseInput, title: 'Supper' }, 'm1', expense, NOW + 1);
  const transfer = model.transferDoc(f, 'ana', {
    fromMemberId: 'm2', toMemberId: 'm1', amountMinor: 1500, currency: 'EUR', date: '2027-01-02',
  }, 'm1', null, NOW);
  const entry = (entityType, entityId, action, diff) =>
    model.changelogEntry(f, 'ana', { entityType, entityId, action, diff, now: NOW });
  return {
    group,
    member,
    expense,
    expenseEdited: edited,
    transfer,
    changelog: [
      entry('GROUP', 'g1', 'CREATED', model.groupDiff(null, group)),
      entry('MEMBER', 'm1', 'CREATED', model.memberDiff(null, member)),
      entry('EXPENSE', 'e1', 'UPDATED', model.expenseDiff(expense, edited)),
      entry('TRANSFER', 't1', 'DELETED', []),
    ],
    invite: model.inviteDoc('ana', { ...group, id: 'g1' }, [member], NOW),
    user: model.userDoc(f, { displayName: 'Ana', preferredCurrency: 'EUR', linkedProviders: ['google.com'] }),
  };
}

export const render = () => `${JSON.stringify(webDocuments(), null, 2)}\n`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) writeFileSync(fileURLToPath(FILE), render());
