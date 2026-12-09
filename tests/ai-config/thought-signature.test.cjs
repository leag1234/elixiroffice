// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const web = process.env.EO_WEB_APPS;
assert(web && path.isAbsolute(web), 'Explicit owned EO_WEB_APPS required');

function loadCore(fetch) {
    let ai;
    const window = { fetch };
    const source = fs.readFileSync(path.join(web, 'apps/common/main/lib/elixir-ai/Core.js'), 'utf8');
    vm.runInNewContext(source, {
        window,
        fetch,
        define: (_dependencies, factory) => { ai = factory(); },
        URL,
        performance,
        setTimeout,
        clearTimeout,
        AbortController,
        TextDecoder
    });
    return ai;
}

function sseResponse(chunks) {
    const encoder = new TextEncoder();
    let position = 0;
    return {
        ok: true,
        headers: new Map([['content-type', 'text/event-stream']]),
        body: {
            getReader: () => ({
                read: async () => {
                    if (position >= chunks.length) return { done: true };
                    const value = encoder.encode(chunks[position++]);
                    return { done: false, value };
                }
            })
        }
    };
}

function event(data) {
    return 'data: ' + JSON.stringify(data) + '\n\n';
}

async function runRound(withSignature) {
    const requests = [];
    const signature = 'opaque-signature';
    const responses = [
        sseResponse([
            event({
                choices: [{
                    index: 0,
                    delta: {
                        tool_calls: [{
                            index: 0,
                            id: 'call-1',
                            type: 'function',
                            function: { name: 'write_formula', arguments: '{}' },
                            extra_content: withSignature ? { google: { thought_signature: signature } } : undefined
                        }]
                    },
                    finish_reason: 'tool_calls'
                }]
            }),
            'data: [DONE]\n\n'
        ]),
        sseResponse([
            event({ choices: [{ index: 0, delta: { content: 'done' }, finish_reason: 'stop' }] }),
            'data: [DONE]\n\n'
        ])
    ];
    const ai = loadCore(async (url, options) => {
        requests.push(JSON.parse(options.body));
        return responses[requests.length - 1];
    });

    const messages = [{ role: 'user', content: 'Write a formula' }];
    const settings = { endpoint: 'https://example.test/v1', model: 'gemini-3-test' };
    const first = await ai.Connector.chat({ settings, messages, tools: [{ type: 'function', function: { name: 'write_formula' } }] });
    messages.push(first.message);
    messages.push({ role: 'tool', tool_call_id: 'call-1', content: '{"ok":true}' });
    await ai.Connector.chat({ settings, messages });

    return { requests, first };
}

test('streamed Gemini thought signatures are replayed unchanged', async () => {
    const { requests, first } = await runRound(true);
    assert.equal(first.message.tool_calls[0].extra_content.google.thought_signature, 'opaque-signature');
    const replayed = requests[1].messages.find(message => message.role === 'assistant');
    assert.equal(replayed.tool_calls[0].extra_content.google.thought_signature, 'opaque-signature');
});

test('streamed tool calls without provider extensions stay unchanged', async () => {
    const { requests, first } = await runRound(false);
    assert.equal('extra_content' in first.message.tool_calls[0], false);
    const replayed = requests[1].messages.find(message => message.role === 'assistant');
    assert.equal('extra_content' in replayed.tool_calls[0], false);
});
