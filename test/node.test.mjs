import assert from 'node:assert/strict'
import { test } from 'node:test'
import { usdtFee } from '../fee.mjs'
import { cases, serve } from './stub.mjs'

for (const example of cases) {
  test(example.name, async () => {
    const { close, ...urls } = await serve(example)
    try {
      const fee = usdtFee({ to: example.to, from: example.from, amount: example.amount, ...urls })
      if (example.error) await assert.rejects(fee, (error) => error.message.includes(example.error))
      else assert.deepEqual(await fee, example.expected)
    } finally {
      close()
    }
  })
}
