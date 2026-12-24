// Runs the Python and Go command lines against the same cases: node --test test/other.test.mjs
// COMMAND is the program to test, for example COMMAND="python3 tron_usdt_fee.py --json"
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { test } from 'node:test'
import { cases, serve } from './stub.mjs'

const [program, ...fixed] = process.env.COMMAND.split(' ')

for (const example of cases) {
  test(example.name, async () => {
    const { node, priceApi, close } = await serve(example)
    const args = [...fixed, '--amount', example.amount, '--node', node, '--price-api', priceApi, ...(example.from ? ['--from', example.from] : []), example.to]
    const { error, stdout, stderr } = await new Promise((resolve) =>
      execFile(program, args, (error, stdout, stderr) => resolve({ error, stdout, stderr })))
    close()
    if (example.error) {
      assert.equal(error?.code, 1)
      assert.ok(stderr.includes(example.error), stderr)
    } else assert.deepEqual(JSON.parse(stdout), example.expected, stderr)
  })
}
