const test = require('node:test');
const assert = require('node:assert/strict');
const { validateEnv } = require('../src/config/env');
const { computeItemVariance } = require('../src/utils/decimal');
const { PERMISSIONS } = require('../src/constants/permissions');
const { ROLE_CODES, DEFAULT_ROLE_PERMISSIONS } = require('../src/constants/roles');

test('validateEnv enforces construction-new database name warning if mismatched', () => {
  const wrongDb = validateEnv({
    NODE_ENV: 'development',
    PORT: '5000',
    DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/other_db',
    JWT_ACCESS_SECRET: 'super-long-random-secret-value-123456',
  });
  assert.ok(
    wrongDb.warnings.some((w) => w.includes('construction-new')),
    'Should warn when DATABASE_URL does not target construction-new'
  );

  const validDb = validateEnv({
    NODE_ENV: 'development',
    PORT: '5000',
    DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/construction-new',
    JWT_ACCESS_SECRET: 'super-long-random-secret-value-123456',
  });
  assert.equal(validDb.warnings.length, 0);
});

test('computeItemVariance handles positive, negative, zero, and null finalCost safely', () => {
  const over = computeItemVariance('42000.00', '44850.25');
  assert.equal(over.variance, '2850.25');
  assert.equal(over.varianceStatus, 'OVER_ESTIMATE');

  const under = computeItemVariance('68000', '66500');
  assert.equal(under.variance, '-1500.00');
  assert.equal(under.varianceStatus, 'UNDER_ESTIMATE');

  const exact = computeItemVariance('48000', '48000.00');
  assert.equal(exact.variance, '0.00');
  assert.equal(exact.varianceStatus, 'ON_ESTIMATE');

  const unknownFinal = computeItemVariance('65000', null);
  assert.equal(unknownFinal.finalCost, null);
  assert.equal(unknownFinal.variance, null);
  assert.equal(unknownFinal.varianceStatus, 'PENDING_FINAL_COST');
});

test('centralized role permission matrix enforces least privilege for VIEW_ONLY', () => {
  const viewOnlyPerms = DEFAULT_ROLE_PERMISSIONS[ROLE_CODES.VIEW_ONLY];
  assert.ok(viewOnlyPerms.includes(PERMISSIONS.PROPERTY_READ));
  assert.ok(!viewOnlyPerms.includes(PERMISSIONS.PROPERTY_CREATE));
  assert.ok(!viewOnlyPerms.includes(PERMISSIONS.MESSAGE_SEND));
  assert.ok(!viewOnlyPerms.includes(PERMISSIONS.USER_MANAGE));
});
