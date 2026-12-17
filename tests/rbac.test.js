const test = require('node:test');
const assert = require('node:assert/strict');
const { requirePermission } = require('../src/middleware/authorize');
const { extractBearerToken } = require('../src/middleware/authenticate');
const { PERMISSIONS } = require('../src/constants/permissions');
const {
  ROLE_CODES,
  DEFAULT_ROLE_PERMISSIONS,
} = require('../src/constants/roles');
const { summarizeRepairItems } = require('../src/utils/serializers');
const { serializeThread } = require('../src/utils/serializers');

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

test('default role permissions match the frontend permission contract', () => {
  assert.deepEqual(DEFAULT_ROLE_PERMISSIONS[ROLE_CODES.ADMIN], [
    ...Object.values(PERMISSIONS),
  ]);

  assert.deepEqual(DEFAULT_ROLE_PERMISSIONS[ROLE_CODES.PROJECT_MANAGER], [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.PROPERTY_READ,
    PERMISSIONS.PROJECT_READ,
    PERMISSIONS.PROJECT_UPDATE,
    PERMISSIONS.BUDGET_READ,
    PERMISSIONS.BUDGET_UPDATE,
    PERMISSIONS.REPAIR_ITEM_CREATE,
    PERMISSIONS.REPAIR_ITEM_UPDATE,
    PERMISSIONS.PHOTO_READ,
    PERMISSIONS.PHOTO_UPLOAD,
    PERMISSIONS.MESSAGE_READ,
    PERMISSIONS.MESSAGE_SEND,
  ]);

  assert.deepEqual(DEFAULT_ROLE_PERMISSIONS[ROLE_CODES.VIEW_ONLY], [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.PROPERTY_READ,
    PERMISSIONS.PROJECT_READ,
    PERMISSIONS.BUDGET_READ,
    PERMISSIONS.PHOTO_READ,
    PERMISSIONS.MESSAGE_READ,
  ]);
});

test('query-string JWTs are rejected by authentication', () => {
  assert.equal(
    extractBearerToken({
      headers: {},
      query: { token: 'secret-jwt' },
    }),
    null
  );
  assert.equal(
    extractBearerToken({
      headers: { authorization: 'Bearer header-jwt' },
      query: {},
    }),
    'header-jwt'
  );
});

test('serializeThread calculates unread state per authenticated user', () => {
  const thread = {
    id: 'thread-1',
    subject: 'Site update',
    propertyId: 'property-1',
    projectId: '',
    tag: 'Site Update',
    readStates: [{ lastReadAt: new Date('2026-12-15T10:00:00.000Z') }],
    messages: [
      {
        id: 'message-1',
        senderUserId: 'user-2',
        createdAt: new Date('2026-12-15T09:00:00.000Z'),
        body: 'Earlier message',
      },
      {
        id: 'message-2',
        senderUserId: 'user-2',
        createdAt: new Date('2026-12-15T11:00:00.000Z'),
        body: 'New message',
      },
    ],
  };

  assert.equal(serializeThread(thread, 'user-1').unread, true);
  assert.equal(
    serializeThread(
      {
        ...thread,
        readStates: [{ lastReadAt: new Date('2026-12-15T12:00:00.000Z') }],
      },
      'user-1'
    ).unread,
    false
  );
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
  assert.equal(summary.paidTotal, '0.00');
  assert.equal(summary.invoicedTotal, '0.00');
  assert.equal(summary.committedTotal, '0.00');
  assert.equal(summary.estimatedStatusTotal, '0.00');
});
