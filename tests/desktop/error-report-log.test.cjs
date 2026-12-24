'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

test('appends timestamped blocks and keeps the log under 64 KiB', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eo-error-report-'));
    try {
        const log = require('../../desktop/error-report-log.cjs').create(() => dir);
        await log.append('first');
        await log.append('second');

        const file = path.join(dir, 'error-reports.log');
        const text = await fs.readFile(file, 'utf8');
        assert.match(text, /--- .+ ---\nfirst\n\n--- .+ ---\nsecond\n\n$/);

        const stat = await fs.stat(file);
        assert.equal(stat.mode & 0o777, 0o600);

        await log.append('x'.repeat(70000));
        const after = await fs.stat(file);
        assert.ok(after.size <= 64 * 1024);

        const truncated = await fs.readFile(file, 'utf8');
        assert.ok(truncated.includes('x'));
        assert.ok(!truncated.includes('first'));
    } finally {
        await fs.rm(dir, {recursive: true, force: true});
    }
});
