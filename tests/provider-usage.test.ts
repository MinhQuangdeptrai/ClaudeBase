import test from 'node:test'
import { agyTerminalArgs, type AgyRow } from '../src/agy'
import assert from 'node:assert/strict'
import { parseAntigravity, parseVilao, ProviderUsage, vilaoAccountKey } from '../src/provider-usage'

test('Vilao displays only the validated balance in VND with zero and signed balances intact', () => {
  assert.deepEqual(
    parseVilao({ balance: '0', api_key: 'not-for-renderer', last_request: { total_cost: 100 } }),
    { kind: 'vilao', balance: 0, currency: 'VND' },
  )
  assert.deepEqual(parseVilao({ balance: -3 }), { kind: 'vilao', balance: -3, currency: 'VND' })
  for (const value of [null, undefined, '', true, NaN, '2 bad'])
    assert.throws(() => parseVilao({ balance: value }))
})
test('Antigravity preserves native quota groups, zero quota and optional reset without leaking raw output', () => {
  const data = parseAntigravity({
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Group A',
            description: 'Models within this group: Model A, Model B',
            buckets: [
              {
                name: 'Short window',
                window: 'short',
                remaining_fraction: 0.78,
                reset_time: '2027-06-01T00:00:00Z',
                account_email: 'private',
              },
              { name: 'Long window', window: 'long', remaining_fraction: 0 },
              { name: 'Invalid quota', remaining_fraction: 4 },
            ],
          },
        ],
      },
    },
    usage: { input_tokens: 9988 },
  })
  assert.deepEqual(data, {
    kind: 'antigravity',
    groups: [
      {
        name: 'Group A',
        description: 'Models within this group: Model A, Model B',
        buckets: [
          {
            name: 'Short window',
            window: 'short',
            remaining: 0.78,
            reset: Date.parse('2027-06-01T00:00:00Z'),
          },
          { name: 'Long window', window: 'long', remaining: 0, reset: undefined },
        ],
      },
    ],
  })
  assert.throws(() => parseAntigravity({ usage: { total_tokens: 333 } }))
})
test('account caches deduplicate queries, keep the previous balance on failure and back off', async () => {
  const originalNow = Date.now
  let time = 100_000
  Date.now = () => time
  try {
    const client = new ProviderUsage()
    let calls = 0
    async function fetchBalance() {
      calls++
      return parseVilao({ balance: 12 })
    }
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => client.load('vilao', 'account1', fetchBalance, 5, false)),
    )
    assert.equal(calls, 1)
    assert.equal(responses[0].updated, time)
    assert.deepEqual(responses[0], responses[4])
    time += 31_000
    const failed = () =>
      client.load(
        'vilao',
        'account1',
        async () => {
          calls++
          throw Error('private string')
        },
        5,
        true,
      )
    const [first, second] = await Promise.all([failed(), failed()])
    assert.equal(calls, 2)
    assert.equal(first.stale, true)
    assert.deepEqual(first.data, responses[0].data)
    assert.deepEqual(first, second)
    assert.doesNotMatch(JSON.stringify(first), /private string/)
    time += 3_000
    await failed()
    assert.equal(calls, 2)
    const another = await client.load('vilao', 'account2', async () => parseVilao({ balance: 99 }), 5, false)
    assert.notDeepEqual(another.data, first.data)
  } finally {
    Date.now = originalNow
  }
})

test('Antigravity native terminal receives only the exact supported model and effort flags', () => {
  const row: AgyRow = {
    id: 'local',
    cwd: 'test',
    state: 'done',
    native: 'native',
    model: 'gemini-4-carbon',
    effort: 'medium',
  }
  assert.deepEqual(agyTerminalArgs(row), [
    '--conversation',
    'native',
    '--model',
    'gemini-4-carbon',
    '--effort',
    'medium',
  ])
  assert.deepEqual(agyTerminalArgs({ ...row, effort: 'extra' }), [
    '--conversation',
    'native',
    '--model',
    'gemini-4-carbon',
  ])
  assert.deepEqual(agyTerminalArgs({ ...row, model: '--print', effort: undefined }), [
    '--conversation',
    'native',
  ])
})

test('a workspace cannot route any other account credential into Vilao background refresh', () => {
  const account = { ANTHROPIC_BASE_URL: 'https://api.vilao.ai', ANTHROPIC_AUTH_TOKEN: 'fixture-vilao' }
  assert.equal(vilaoAccountKey(account, account, {}), 'fixture-vilao')
  assert.equal(vilaoAccountKey(account, { ANTHROPIC_AUTH_TOKEN: 'fixture-other' }, {}), undefined)
  assert.equal(
    vilaoAccountKey({ ...account, ANTHROPIC_AUTH_TOKEN: 'workspace-override' }, account, {}),
    undefined,
  )
  assert.equal(
    vilaoAccountKey({ ...account, ANTHROPIC_BASE_URL: 'https://api.vilao.ai.invalid/' }, account, {}),
    undefined,
  )
})
