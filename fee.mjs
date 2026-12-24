const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
const EXAMPLE_SENDER = 'TNXoiAJ3dct8Fjg4M9fkLFh9S2v9TXc32G'
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const TRANSFER_BANDWIDTH = 345
const SMALLEST_RENTAL = 32_000

export const DEFAULT_NODE = 'https://tron-rpc.publicnode.com'
export const DEFAULT_PRICE_API = 'https://apiv2.tronergy.io/api/relayer_tron/public/rate'

const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

async function addressToWord(address) {
  let number = 0n
  for (const character of address) {
    const digit = ALPHABET.indexOf(character)
    if (digit < 0) throw new Error(`not a TRON address: ${address}`)
    number = number * 58n + BigInt(digit)
  }
  const hex = number.toString(16).padStart(50, '0')
  const bytes = Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16))
  const checksum = (await sha256(await sha256(bytes.slice(0, 21)))).slice(0, 4)
  if (bytes.length !== 25 || bytes[0] !== 0x41 || checksum.some((byte, index) => byte !== bytes[21 + index])) {
    throw new Error(`not a TRON address: ${address}`)
  }
  return hex.slice(2, 42).padStart(64, '0')
}

function amountToWord(amount) {
  const match = /^(\d{1,15})(?:\.(\d{1,6}))?$/.exec(amount)
  if (!match) throw new Error(`not a USDT amount: ${amount}`)
  return BigInt(match[1] + (match[2] ?? '').padEnd(6, '0')).toString(16).padStart(64, '0')
}

async function readJson(url, body) {
  const response = await fetch(url, {
    ...(body && { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`)
  const data = await response.json()
  if (data.Error) throw new Error(data.Error)
  return data
}

/** Cost of one USDT (TRC-20) transfer. Reads only: signs nothing and sends nothing. */
export async function usdtFee({ to, from, amount = '1', node = DEFAULT_NODE, priceApi = DEFAULT_PRICE_API }) {
  const sender = from ?? EXAMPLE_SENDER
  const [recipientWord] = await Promise.all([addressToWord(to), addressToWord(sender)])
  const amountWord = amountToWord(String(amount))
  const wallet = (method, body = {}) => readJson(`${node}/wallet/${method}`, body)
  const simulate = (function_selector, parameter) =>
    wallet('triggerconstantcontract', {
      owner_address: sender, contract_address: USDT, function_selector, parameter, visible: true,
    })

  const [transfer, balance, resources, parameters] = await Promise.all([
    simulate('transfer(address,uint256)', recipientWord + amountWord),
    simulate('balanceOf(address)', recipientWord),
    from ? wallet('getaccountresource', { address: from, visible: true }) : null,
    wallet('getchainparameters'),
  ])

  if (!transfer.result?.result || transfer.result.message || transfer.transaction?.ret?.[0]?.ret === 'FAILED') {
    throw new Error(`the transfer would fail: ${transfer.result?.message ?? 'no reason given'}. Does ${sender} hold ${amount} USDT?`)
  }

  const chain = Object.fromEntries(parameters.chainParameter.map(({ key, value }) => [key, value ?? 0]))
  const energyNeeded = transfer.energy_used
  const energyAvailable = resources && Math.max(0, (resources.EnergyLimit ?? 0) - (resources.EnergyUsed ?? 0))
  const energyMissing = Math.max(0, energyNeeded - (energyAvailable ?? 0))
  const bandwidth = resources
    ? Math.max((resources.freeNetLimit ?? 0) - (resources.freeNetUsed ?? 0), (resources.NetLimit ?? 0) - (resources.NetUsed ?? 0))
    : 0
  const burnSun = energyMissing * chain.getEnergyFee

  let rental = null
  if (energyMissing > 0) {
    rental = await readJson(`${priceApi}?energy=${Math.max(energyMissing, SMALLEST_RENTAL)}`).catch(() => null)
  }
  const rentSun = rental?.ok ? Number(rental.priceSun) : null

  let advice = 'RENT'
  if (energyMissing === 0) advice = 'ENOUGH_ENERGY'
  else if (rentSun === null) advice = 'NO_PRICE'
  else if (rentSun >= burnSun) advice = 'BURN'

  return {
    recipient: to,
    sender: from ?? null,
    amount: String(amount),
    recipientHoldsUsdt: BigInt(`0x${balance.constant_result[0]}`) > 0n,
    energyNeeded,
    energyAvailable,
    energyMissing,
    burnSun,
    bandwidthSun: bandwidth >= TRANSFER_BANDWIDTH ? 0 : TRANSFER_BANDWIDTH * chain.getTransactionFee,
    feeLimitSun: Math.max(30_000_000, Math.ceil((energyNeeded * chain.getEnergyFee * 11) / 10)),
    rentSun,
    rentBilledEnergy: rentSun === null ? null : rental.billedEnergy,
    rentQuotedAt: rentSun === null ? null : rental.quotedAt,
    advice,
  }
}
