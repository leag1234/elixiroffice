const test = require('node:test');
const assert = require('node:assert');

const {
  installPhase,
  evaluatePositive,
  evaluateNegative,
  BACKUP_RE,
} = require('../../tools/release/update-gate/drive-linux.cjs');

test('positive result requires version, bytes, and backup', () => {
  assert.deepEqual(
    evaluatePositive({
      installed: 'new',
      newHash: 'new',
      backup: 'backup',
      runningVersion: '0.0.0-rc.2',
    }),
    { version: true, bytes: true, backup: true },
  );
  assert.equal(
    evaluatePositive({
      installed: 'old',
      newHash: 'new',
      backup: 'backup',
      runningVersion: '0.0.0-rc.2',
    }).bytes,
    false,
  );
});

test('negative result requires refusal and unchanged bytes', () => {
  assert.deepEqual(
    evaluateNegative({ installed: 'old', oldHash: 'old', refused: true }),
    { bytes: true, refused: true },
  );
  assert.equal(
    evaluateNegative({ installed: 'new', oldHash: 'old', refused: true }).bytes,
    false,
  );
  assert.equal(
    evaluateNegative({ installed: 'old', oldHash: 'old', refused: false }).refused,
    false,
  );
});

test('backup names use the updater convention', () => {
  assert.match(
    '.ElixirOffice.AppImage.eo-backup-0123456789abcdef0123456789abcdef',
    BACKUP_RE,
  );
  assert.doesNotMatch('ElixirOffice.AppImage', BACKUP_RE);
});

test('install phase is null-safe', () => {
  assert.equal(installPhase(null), null);
  assert.equal(installPhase({}), null);
  assert.equal(installPhase({ install: null }), null);
  assert.equal(installPhase({ install: { phase: 'available' } }), 'available');
});
