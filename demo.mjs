import { usdtFee } from './fee.mjs'
import { printFee } from './print.mjs'

for (const to of ['TNXoiAJ3dct8Fjg4M9fkLFh9S2v9TXc32G', 'TEwq5r7nU7eDzeTLPUkPsgdPEhv5fGdW44']) {
  printFee(await usdtFee({ to }))
  console.log()
}
console.log('Try your own: node cli.mjs RECIPIENT --from SENDER --amount 25')
