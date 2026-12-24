'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const MAX_LOG_SIZE = 64 * 1024;
const LOG_MODE = 0o600;

function create(getUserDataPath) {
    return {
        async append(report) {
            const dir = getUserDataPath();
            await fsp.mkdir(dir, {recursive: true});

            const file = path.join(dir, 'error-reports.log');
            const block = `--- ${new Date().toISOString()} ---\n${String(report)}\n\n`;
            let data = Buffer.from(block);
            if (data.length > MAX_LOG_SIZE) {
                data = data.slice(0, MAX_LOG_SIZE);
            }

            const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_APPEND |
                (fs.constants.O_NOFOLLOW || 0);
            const handle = await fsp.open(file, flags, LOG_MODE);

            try {
                await handle.chmod(LOG_MODE);
                const size = (await handle.stat()).size;

                if (size + data.length > MAX_LOG_SIZE) {
                    const keep = Math.max(0, MAX_LOG_SIZE - data.length);
                    if (keep > 0) {
                        const readFlags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
                        const readHandle = await fsp.open(file, readFlags);
                        const buffer = Buffer.alloc(keep);
                        await readHandle.read(buffer, 0, keep, size - keep);
                        await readHandle.close();
                        await handle.truncate(0);
                        await handle.write(buffer);
                    } else {
                        await handle.truncate(0);
                    }
                }

                await handle.write(data);
            } finally {
                await handle.close();
            }
        }
    };
}

module.exports = {create};
