# tron-usdt-fee: what will this USDT transfer cost on TRON?

A USDT (TRC-20) transfer needs **64,285 energy** if the recipient holds USDT and **130,285** if the recipient holds none. Without energy the sender burns **6.4285 or 13.0285 TRX**, plus 0.345 TRX when there is no free bandwidth.

This tool checks which one applies to your recipient. It simulates the exact transfer on a TRON node, subtracts the energy the sender already has, and tells you whether to burn TRX, rent energy or do nothing. No API key, no wallet, no signing.

```sh
npx tron-usdt-fee TEwq5r7nU7eDzeTLPUkPsgdPEhv5fGdW44
```

```text
Recipient       TEwq5r7nU7eDzeTLPUkPsgdPEhv5fGdW44 holds no USDT
Energy needed   130,285
Energy missing  130,285 (add --from to subtract the sender's own energy)
Burn TRX        13.0285 TRX
Rent energy     4.0679 TRX for 131,000 energy, quoted 2026-12-24T15:37:37.365Z
Bandwidth       0.345 TRX, or 0 if the sender has 345 bandwidth
Safe fee_limit  30000000 sun
Advice          Renting costs less than burning, if you send within the hour.
```

[Run it in your browser with StackBlitz](https://stackblitz.com/github/Tronergy/tron-usdt-fee). It needs no account.

## Use it from your language

| Language | Run it now | In your code |
| --- | --- | --- |
| Node.js 20+ | `npx tron-usdt-fee RECIPIENT` | `npm install tron-usdt-fee` |
| Python 3.9+ | `uvx --from git+https://github.com/Tronergy/tron-usdt-fee tron-usdt-fee RECIPIENT` | `pip install git+https://github.com/Tronergy/tron-usdt-fee` |
| Go 1.22+ | `go run github.com/Tronergy/tron-usdt-fee/cmd/tron-usdt-fee@latest RECIPIENT` | `go get github.com/Tronergy/tron-usdt-fee` |

The npm package is ESM only. In a CommonJS file, `require('tron-usdt-fee')` works from Node.js 20.19 and 22.12, and `await import('tron-usdt-fee')` always works.

Options for all three: `--from SENDER`, `--amount 25`, `--node URL`, `--price-api URL`. Node.js and Python print JSON with `--json`; Go always does. In Go, put the options before the recipient.

```js
import { usdtFee } from 'tron-usdt-fee'

const fee = await usdtFee({ to: recipient, from: sender, amount: '25' })
if (fee.advice === 'RENT') console.log(`Rent ${fee.rentBilledEnergy} energy, it saves ${(fee.burnSun - fee.rentSun) / 1e6} TRX`)
```

```python
from tron_usdt_fee import usdt_fee

fee = usdt_fee(recipient, sender=sender, amount="25")
print(fee["advice"], fee["burnSun"] / 1e6, "TRX")
```

```go
fee, err := tronusdtfee.Estimate(ctx, tronusdtfee.Options{To: recipient, From: sender, Amount: "25"})
```

## What the advice means

| `advice` | Meaning |
| --- | --- |
| `ENOUGH_ENERGY` | The sender already has the energy. Do not rent |
| `BURN` | The gap is so small that burning TRX costs the same or less. Do not rent |
| `RENT` | Renting costs less than burning |
| `NO_PRICE` | The rental price could not be read. The burn cost is still right |

## Four mistakes this avoids

1. **Reading `energy_used` from a failed simulation.** When the sender holds too little USDT, `triggerconstantcontract` still answers `"result": {"result": true}` with `energy_used: 8624`. The failure is only in `"message": "REVERT opcode executed"` and `"ret": "FAILED"`. Code that checks only `result.result` sets a fee limit far too low and the real transfer ends with `OUT_OF_ENERGY`. This tool reports an error.
2. **Asking whether the address is new.** What counts is whether the recipient holds USDT now. An address that sent all its USDT away costs 130,285 again.
3. **Setting `fee_limit` from the energy you are missing.** The limit covers all energy of the call, also staked and rented energy. `feeLimitSun` is 30 TRX, or all energy plus 10% if that is more. A tighter limit fails when the recipient sends all its USDT away before your transfer lands, because the transfer then needs 130,285 energy. The limit is a ceiling, not the price.
4. **Sending parallel requests to TronGrid without a key.** On 24 December 2026 a handful of quick calls was answered with "request credit rate exceeded" and a 5 second block. The default here is a public node by PublicNode. Use your own with `--node`.

## How we checked the numbers

On 24 December 2026 at 15:39 UTC we read 60 TRON blocks, every 20th from 89149395 to 89150575. They contain 5,647 successful direct USDT transfers. 4,292 used exactly 64,285 energy and 1,355 used exactly 130,285. No other value appeared. These numbers can change when the network changes the energy factor of the USDT contract, so the tool simulates each time and has no fixed numbers in its code.

`test/cases.json` holds the test cases. The Node.js, Python and Go versions must give the same answer to each one.

## Related tools

- [tron-tx-verdict](https://github.com/Tronergy/tron-tx-verdict): is a sent transaction final, and is it safe to pay again
- [tron-error-explainer](https://github.com/Tronergy/tron-error-explainer): what a TRON error means and what to do next
- [tron-mock-node](https://github.com/Tronergy/tron-mock-node): a mock TRON node for tests of timeouts, lost and failed payments
- [tron-permissions](https://github.com/Tronergy/tron-permissions): read, build and check multisig permissions

## Limits

- The estimate is for a direct `transfer` signed by the sender with one signature. Multi-signature, `transferFrom` and contract wallets cost more.
- Without `--from`, the simulation uses a public address that holds USDT.
- The state can change between the estimate and your transfer, for example when the recipient spends its last USDT.
- The rental price is the live price of one seller, [Tronergy](https://tronergy.io), which made this tool. Compare it with other sellers. The smallest rental billed is 32,000 energy, a rental lasts one hour, and it does not include bandwidth. Renting needs an account with a TRX balance.
- What leaves your computer: both addresses and the amount go to the TRON node. The price API gets only the amount of energy.

To rent the energy from code, see [Rent energy before each USDT payout](https://docs.tronergy.io/docs/guides/payouts?utm_source=github&utm_medium=repository&utm_campaign=tron-usdt-fee). MIT licence.
