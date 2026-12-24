export declare const DEFAULT_NODE: string
export declare const DEFAULT_PRICE_API: string

export interface UsdtFee {
  recipient: string
  /** `null` when no sender was given. */
  sender: string | null
  amount: string
  recipientHoldsUsdt: boolean
  energyNeeded: number
  /** `null` when no sender was given. */
  energyAvailable: number | null
  energyMissing: number
  /** TRX burned for the missing energy, in sun. 1 TRX is 1,000,000 sun. */
  burnSun: number
  /** TRX burned for bandwidth, in sun. 0 when the sender has enough. */
  bandwidthSun: number
  /** A safe `fee_limit`: 30 TRX, or all energy of this transfer plus 10% if that is more. */
  feeLimitSun: number
  /** Price of renting the missing energy from Tronergy for one hour, in sun. */
  rentSun: number | null
  rentBilledEnergy: number | null
  rentQuotedAt: string | null
  advice: 'ENOUGH_ENERGY' | 'RENT' | 'BURN' | 'NO_PRICE'
}

export declare function usdtFee(options: {
  to: string
  from?: string
  amount?: string | number
  node?: string
  priceApi?: string
}): Promise<UsdtFee>
