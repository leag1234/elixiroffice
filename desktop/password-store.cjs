// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

// Chromium's base::nix::GetDesktopEnvironment recognises these desktops; unknown values select basic_text.
const RECOGNISED_DESKTOPS = new Set([
    'gnome', 'unity', 'pantheon', 'xfce', 'kde', 'deepin', 'ukui', 'lxqt', 'budgie', 'cinnamon'
]);

function hasExplicitPasswordStore(argv) {
    return argv.some(arg => arg === '--password-store' || arg.startsWith('--password-store='));
}

function decide({ platform, argv, env }) {
    if (platform !== 'linux' || hasExplicitPasswordStore(argv)) return null;
    const desktops = String(env.XDG_CURRENT_DESKTOP || '').toLowerCase().split(':');
    return desktops.some(desktop => RECOGNISED_DESKTOPS.has(desktop)) ? null : 'gnome-libsecret';
}

module.exports = { decide };
