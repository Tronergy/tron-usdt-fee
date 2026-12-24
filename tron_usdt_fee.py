"""What will this USDT transfer cost on TRON? Reads only: signs nothing and sends nothing."""

import argparse
import hashlib
import json
import re
import ssl
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import certifi

USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"
EXAMPLE_SENDER = "TNXoiAJ3dct8Fjg4M9fkLFh9S2v9TXc32G"
ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
TRANSFER_BANDWIDTH = 345
SMALLEST_RENTAL = 32_000
DEFAULT_NODE = "https://tron-rpc.publicnode.com"
DEFAULT_PRICE_API = "https://apiv2.tronergy.io/api/relayer_tron/public/rate"
ADVICE = {
    "ENOUGH_ENERGY": "The sender has enough energy. Do not rent.",
    "RENT": "Renting costs less than burning, if you send within the hour.",
    "BURN": "Burning costs the same or less. Do not rent.",
    "NO_PRICE": "No rental price right now. Only the burn cost is known.",
}


class FeeError(Exception):
    pass


def _address_to_word(address):
    number = 0
    for character in address:
        digit = ALPHABET.find(character)
        if digit < 0:
            raise FeeError(f"not a TRON address: {address}")
        number = number * 58 + digit
    if number >= 1 << 200:
        raise FeeError(f"not a TRON address: {address}")
    raw = number.to_bytes(25, "big")
    checksum = hashlib.sha256(hashlib.sha256(raw[:21]).digest()).digest()[:4]
    if raw[0] != 0x41 or raw[21:] != checksum:
        raise FeeError(f"not a TRON address: {address}")
    return raw[1:21].hex().zfill(64)


def _amount_to_word(amount):
    match = re.fullmatch(r"([0-9]{1,15})(?:\.([0-9]{1,6}))?", amount)
    if not match:
        raise FeeError(f"not a USDT amount: {amount}")
    return format(int(match[1] + (match[2] or "").ljust(6, "0")), "064x")


def _read_json(url, body=None):
    request = urllib.request.Request(
        url,
        None if body is None else json.dumps(body).encode(),
        {"content-type": "application/json", "user-agent": "tron-usdt-fee"},
    )
    context = ssl.create_default_context(cafile=certifi.where()) if url.startswith("https:") else None
    try:
        with urllib.request.urlopen(request, timeout=15, context=context) as response:
            data = json.load(response)
    except urllib.error.HTTPError as error:
        raise FeeError(f"{request.host} answered {error.code}") from error
    except (OSError, ValueError) as error:
        raise FeeError(f"{request.host}: {error}") from error
    if data.get("Error"):
        raise FeeError(data["Error"])
    return data


def usdt_fee(to, sender=None, amount="1", node=DEFAULT_NODE, price_api=DEFAULT_PRICE_API):
    """Return the cost of one USDT (TRC-20) transfer as a dict. Amounts ending in Sun are integers, 1 TRX is 1,000,000 sun."""
    owner = sender or EXAMPLE_SENDER
    amount = str(amount)
    recipient_word = _address_to_word(to)
    _address_to_word(owner)
    amount_word = _amount_to_word(amount)

    def wallet(method, body):
        return _read_json(f"{node}/wallet/{method}", body)

    def simulate(selector, parameter):
        return wallet(
            "triggerconstantcontract",
            {
                "owner_address": owner,
                "contract_address": USDT,
                "function_selector": selector,
                "parameter": parameter,
                "visible": True,
            },
        )

    with ThreadPoolExecutor(4) as pool:
        transfer_job = pool.submit(simulate, "transfer(address,uint256)", recipient_word + amount_word)
        balance_job = pool.submit(simulate, "balanceOf(address)", recipient_word)
        chain_job = pool.submit(wallet, "getchainparameters", {})
        resources_job = pool.submit(wallet, "getaccountresource", {"address": sender, "visible": True}) if sender else None
        transfer, balance = transfer_job.result(), balance_job.result()
        chain = {item["key"]: item.get("value", 0) for item in chain_job.result()["chainParameter"]}
        resources = resources_job.result() if resources_job else None

    result = transfer.get("result", {})
    status = (transfer.get("transaction", {}).get("ret") or [{}])[0].get("ret")
    if not result.get("result") or result.get("message") or status == "FAILED":
        reason = result.get("message", "no reason given")
        raise FeeError(f"the transfer would fail: {reason}. Does {owner} hold {amount} USDT?")

    needed = transfer["energy_used"]
    available, bandwidth = None, 0
    if resources is not None:
        available = max(0, resources.get("EnergyLimit", 0) - resources.get("EnergyUsed", 0))
        bandwidth = max(
            resources.get("freeNetLimit", 0) - resources.get("freeNetUsed", 0),
            resources.get("NetLimit", 0) - resources.get("NetUsed", 0),
        )
    missing = max(0, needed - (available or 0))
    burn_sun = missing * chain["getEnergyFee"]

    rental = {}
    if missing:
        try:
            rental = _read_json(f"{price_api}?energy={max(missing, SMALLEST_RENTAL)}")
        except FeeError:
            pass
    rent_sun = int(rental["priceSun"]) if rental.get("ok") else None

    if not missing:
        advice = "ENOUGH_ENERGY"
    elif rent_sun is None:
        advice = "NO_PRICE"
    else:
        advice = "BURN" if rent_sun >= burn_sun else "RENT"

    return {
        "recipient": to,
        "sender": sender,
        "amount": amount,
        "recipientHoldsUsdt": int(balance["constant_result"][0], 16) > 0,
        "energyNeeded": needed,
        "energyAvailable": available,
        "energyMissing": missing,
        "burnSun": burn_sun,
        "bandwidthSun": 0 if bandwidth >= TRANSFER_BANDWIDTH else TRANSFER_BANDWIDTH * chain["getTransactionFee"],
        "feeLimitSun": max(30_000_000, -(-needed * chain["getEnergyFee"] * 11 // 10)),
        "rentSun": rent_sun,
        "rentBilledEnergy": None if rent_sun is None else rental["billedEnergy"],
        "rentQuotedAt": None if rent_sun is None else rental["quotedAt"],
        "advice": advice,
    }


def _trx(sun):
    return f"{sun / 1e6:.6f}".rstrip("0").rstrip(".") + " TRX"


def main():
    parser = argparse.ArgumentParser(prog="tron-usdt-fee", description="Cost of one USDT (TRC-20) transfer on TRON")
    parser.add_argument("recipient")
    parser.add_argument("--from", dest="sender")
    parser.add_argument("--amount", default="1")
    parser.add_argument("--node", default=DEFAULT_NODE)
    parser.add_argument("--price-api", default=DEFAULT_PRICE_API)
    parser.add_argument("--json", action="store_true")
    options = parser.parse_args()
    try:
        fee = usdt_fee(options.recipient, options.sender, options.amount, options.node, options.price_api)
    except FeeError as error:
        sys.exit(str(error))
    if options.json:
        print(json.dumps(fee, indent=2))
        return
    rent = "-"
    if fee["rentSun"] is not None:
        rent = f"{_trx(fee['rentSun'])} for {fee['rentBilledEnergy']:,} energy, quoted {fee['rentQuotedAt']}"
    hint = "" if options.sender else " (add --from to subtract the sender's own energy)"
    bandwidth_hint = "" if options.sender else ", or 0 if the sender has 345 bandwidth"
    for name, value in (
        ("Recipient", f"{fee['recipient']} holds {'USDT' if fee['recipientHoldsUsdt'] else 'no USDT'}"),
        ("Energy needed", f"{fee['energyNeeded']:,}"),
        ("Energy missing", f"{fee['energyMissing']:,}{hint}"),
        ("Burn TRX", _trx(fee["burnSun"])),
        ("Rent energy", rent),
        ("Bandwidth", _trx(fee["bandwidthSun"]) + bandwidth_hint),
        ("Safe fee_limit", f"{fee['feeLimitSun']} sun"),
        ("Advice", ADVICE[fee["advice"]]),
    ):
        print(f"{name:<16}{value}")


if __name__ == "__main__":
    main()
