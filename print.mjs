const ADVICE = {
  ENOUGH_ENERGY: 'The sender has enough energy. Do not rent.',
  RENT: 'Renting costs less than burning, if you send within the hour.',
  BURN: 'Burning costs the same or less. Do not rent.',
  NO_PRICE: 'No rental price right now. Only the burn cost is known.',
}
const trx = (sun) => `${sun / 1e6} TRX`
const count = (number) => number.toLocaleString('en-US')

export function printFee(fee) {
  const rows = [
    ['Recipient', `${fee.recipient} ${fee.recipientHoldsUsdt ? 'holds USDT' : 'holds no USDT'}`],
    ['Energy needed', count(fee.energyNeeded)],
    ['Energy missing', fee.sender ? count(fee.energyMissing) : `${count(fee.energyMissing)} (add --from to subtract the sender's own energy)`],
    ['Burn TRX', trx(fee.burnSun)],
    ['Rent energy', fee.rentSun === null ? '-' : `${trx(fee.rentSun)} for ${count(fee.rentBilledEnergy)} energy, quoted ${fee.rentQuotedAt}`],
    ['Bandwidth', fee.sender ? trx(fee.bandwidthSun) : `${trx(fee.bandwidthSun)}, or 0 if the sender has 345 bandwidth`],
    ['Safe fee_limit', `${fee.feeLimitSun} sun`],
    ['Advice', ADVICE[fee.advice]],
  ]
  for (const [name, value] of rows) console.log(`${name.padEnd(16)}${value}`)
}
