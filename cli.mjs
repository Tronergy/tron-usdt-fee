#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { usdtFee } from './fee.mjs'
import { printFee } from './print.mjs'

const HELP = `Usage: tron-usdt-fee RECIPIENT [--from SENDER] [--amount 1] [--node URL] [--price-api URL] [--json]`
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      from: { type: 'string' }, amount: { type: 'string' }, node: { type: 'string' }, 'price-api': { type: 'string' },
      json: { type: 'boolean' }, help: { type: 'boolean' },
    },
  })
  if (values.help || positionals.length !== 1) {
    console.log(HELP)
    process.exitCode = values.help ? 0 : 2
  } else {
    const fee = await usdtFee({ to: positionals[0], from: values.from, amount: values.amount, node: values.node, priceApi: values['price-api'] })
    if (values.json) console.log(JSON.stringify(fee, null, 2))
    else printFee(fee)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
