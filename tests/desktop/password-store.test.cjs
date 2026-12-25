// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const passwordStore = require('../../desktop/password-store.cjs');

test('unknown Linux desktops use gnome-libsecret', () => {
    assert.equal(passwordStore.decide({ platform: 'linux', argv: [], env: { XDG_CURRENT_DESKTOP: 'niri' } }), 'gnome-libsecret');
    assert.equal(passwordStore.decide({ platform: 'linux', argv: [], env: { XDG_CURRENT_DESKTOP: 'sway' } }), 'gnome-libsecret');
});

test('recognised Linux desktops keep Electron’s default choice', () => {
    assert.equal(passwordStore.decide({ platform: 'linux', argv: [], env: { XDG_CURRENT_DESKTOP: 'GNOME' } }), null);
    assert.equal(passwordStore.decide({ platform: 'linux', argv: [], env: { XDG_CURRENT_DESKTOP: 'KDE' } }), null);
    assert.equal(passwordStore.decide({ platform: 'linux', argv: [], env: { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' } }), null);
});

test('explicit password-store and non-Linux platforms are left alone', () => {
    assert.equal(passwordStore.decide({ platform: 'linux', argv: ['--password-store=basic_text'], env: { XDG_CURRENT_DESKTOP: 'niri' } }), null);
    assert.equal(passwordStore.decide({ platform: 'linux', argv: ['--password-store', 'basic_text'], env: { XDG_CURRENT_DESKTOP: 'niri' } }), null);
    assert.equal(passwordStore.decide({ platform: 'darwin', argv: [], env: { XDG_CURRENT_DESKTOP: 'niri' } }), null);
});
