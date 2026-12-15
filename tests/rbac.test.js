const test = require('node:test');
const assert = require('node:assert/strict');
const { requirePermission } = require('../src/middleware/authorize');
const { PERMISSIONS } = require('../src/constants/permissions');
const { summarizeRepairItems } = require('../src/utils/serializers');

function runMiddleware(mw, req) {
  return new Promise((resolve) => {
    mw(req, {}, (err) => resolve(err || null));
  });
}

test('requirePermission denies VIEW_ONLY users from mutating budgets or sending messages', async () => {
  const viewOnlyReq = {
    user: {
      id: 'usr-5',
      roleCode: 'VIEW_ONLY',
      permissions: [
        PERMISSIONS.DASHBOARD_READ,
        PERMISSIONS.PROPERTY_READ,
        PERMISSIONS.BUDGET_READ,
        PERMISSIONS.MESSAGE_READ,
      ],
    },
  };

  const errBudget = await runMiddleware(
    requirePermission(PERMISSIONS.REPAIR_ITEM_CREATE),
    viewOnlyReq
  );
  assert.ok(errBudget);
  assert.equal(errBudget.statusCode, 403);
  assert.equal(errBudget.code, 'FORBIDDEN');

  const errMessage = await runMiddleware(
    requirePermission(PERMISSIONS.MESSAGE_SEND),
    viewOnlyReq
  );
  assert.ok(errMessage);
  assert.equal(errMessage.statusCode, 403);

  const errRead = await runMiddleware(
    requirePermission(PERMISSIONS.PROPERTY_READ),
    viewOnlyReq
  );
  assert.equal(errRead, null);
});

test('summarizeRepairItems computes Decimal-safe totals without treating null finalCost as zero', () => {
  const summary = summarizeRepairItems([
    { estimatedCost: '42000.00', finalCost: '44850.00' }, // +2850.00
    { estimatedCost: '68000.00', finalCost: '66500.00' }, // -1500.00
    { estimatedCost: '65000.00', finalCost: null },       // pending
  ]);

  assert.equal(summary.itemCount, 3);
  assert.equal(summary.pendingFinalCostCount, 1);
  assert.equal(summary.estimatedTotal, '175000.00');
  assert.equal(summary.finalKnownTotal, '111350.00');
  assert.equal(summary.knownVarianceTotal, '1350.00');
});
