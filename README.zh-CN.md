# tron-usdt-fee：这笔 USDT 转账在波场上要花多少手续费？

[English](README.md) | 简体中文 | [Русский](README.ru.md)

2026 年 12 月，一笔 USDT（TRC-20）转账需要 **64,285 能量**（接收地址已有 USDT）或 **130,285 能量**（接收地址没有 USDT）。能量按 65,000 和 131,000 两档出售。发送地址没有能量时，网络按 100 sun 的单价燃烧 **6.4285 或 13.0285 TRX**；免费带宽用完后，再燃烧 0.345 TRX。我们最近一次用真实区块核对这些数字是在 2026 年 12 月 26 日，见[数字怎么来的](#数字怎么来的)。

这个工具会在 TRON 节点上模拟你的这笔转账，扣除发送地址已有的能量，然后告诉你：直接燃烧 TRX、租用能量，还是什么都不用做。不需要 API 密钥，不用连接钱包，也不需要签名。

```sh
npx tron-usdt-fee TEwq5r7nU7eDzeTLPUkPsgdPEhv5fGdW44
```

```text
Recipient       TEwq5r7nU7eDzeTLPUkPsgdPEhv5fGdW44 holds no USDT
Energy needed   130,285
Energy missing  130,285 (add --from to subtract the sender's own energy)
Burn TRX        13.0285 TRX
Rent energy     2.771 TRX for 131,000 energy, quoted 2026-12-26T21:54:37.091Z
Bandwidth       0.345 TRX, or 0 if the sender has 345 bandwidth
Safe fee_limit  30000000 sun
Advice          Renting costs less than burning, if you send within the hour.
```

这是 2026 年 12 月 26 日的真实输出，依次为：接收地址、所需能量、还缺多少能量、燃烧的 TRX、租用价格、带宽、安全的 `fee_limit` 和建议。租用价格一天内会变，做决定前请重新运行一次。

也可以[用 StackBlitz 在浏览器里运行](https://stackblitz.com/github/Tronergy/tron-usdt-fee)，不需要账户。

## 选择你的语言

| 语言 | 直接运行 | 在代码中使用 |
| --- | --- | --- |
| Node.js 20+ | `npx tron-usdt-fee 接收地址` | `npm install tron-usdt-fee` |
| Python 3.9+ | `uvx --from git+https://github.com/Tronergy/tron-usdt-fee tron-usdt-fee 接收地址` | `pip install git+https://github.com/Tronergy/tron-usdt-fee` |
| Go 1.22+ | `go run github.com/Tronergy/tron-usdt-fee/cmd/tron-usdt-fee@latest 接收地址` | `go get github.com/Tronergy/tron-usdt-fee` |

三种语言的参数相同：`--from 发送地址`、`--amount 25`、`--node URL`、`--price-api URL`。Node.js 和 Python 加 `--json` 输出 JSON，Go 始终输出 JSON。使用 Go 时，参数要写在接收地址前面。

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

## 建议的含义

| `advice` | 含义 |
| --- | --- |
| `ENOUGH_ENERGY` | 发送地址的能量已经够用，不用租 |
| `BURN` | 只差一点能量，燃烧 TRX 的费用相同或更低，不用租 |
| `RENT` | 租用能量比燃烧 TRX 花费少 |
| `NO_PRICE` | 读不到租用价格，但燃烧 TRX 的费用仍然准确 |

## 不注册账户订购能量，也可以在 AI 对话里完成

如果建议是 `RENT`，可以用一笔 TRX 付款向我们（Tronergy）购买能量。把两个地址填进这个链接：

```text
https://dash.tronergy.io/buy#from=SENDER&to=RECIPIENT
```

页面会检查接收地址，选择 65,000 或 131,000 能量，并显示价格。点击创建付款之前，不会产生订单。

也可以让 AI 助手来做。接入我们的 MCP 服务器 `https://docs.tronergy.io/mcp` 后，它可以用 `create_energy_order` 工具在对话里创建未付款的订单，并返回准确金额和付款页面。步骤见[在聊天中订购能量](https://docs.tronergy.io/zh/docs/guides/order-in-chat)。

- `SENDER` 是你自己的、持有 USDT 的钱包，也就是发送地址。能量会到这个地址。
- 用自己的钱包一次付清准确金额，不要从交易所付款。
- 能量到账之前，不要转出 USDT。到账后有效 1 小时。
- 整个过程不需要私钥或助记词。

关于手续费的更多说明：[USDT TRC20 转账手续费](https://tronergy.io/zh/usdt-trc20-fee)、[租了能量，为什么还燃烧 TRX](https://tronergy.io/zh/trx-burned-after-renting-energy)。

## 它能避免的四个错误

1. **模拟失败了，却照样使用 `energy_used`。** 发送地址的 USDT 不够时，`triggerconstantcontract` 仍然返回 `"result": {"result": true}` 和 `energy_used: 8624`。失败只体现在 `"message": "REVERT opcode executed"` 和 `"ret": "FAILED"` 里。只检查 `result.result` 的代码会把 `fee_limit` 设得过低，真正转账时以 `OUT_OF_ENERGY` 失败。本工具会直接报错。
2. **只判断地址是不是新地址。** 真正要看的是接收地址现在有没有 USDT。USDT 全部转走后，再向它转账又需要 130,285 能量。
3. **按还缺的能量设置 `fee_limit`。** 这个上限要覆盖合约调用消耗的全部能量，包括质押得来的和租来的。`feeLimitSun` 取 30 TRX；如果全部能量加 10% 更高，就取后者。上限设得太紧，万一接收地址在你的转账上链前转走全部 USDT，所需能量变成 130,285，转账就会失败。`fee_limit` 是上限，不是实际费用。
4. **不带密钥并发请求 TronGrid。** 2026 年 12 月 24 日，几次连续请求就得到 “request credit rate exceeded”，并被限制 5 秒。本工具默认使用 PublicNode 的公共节点，可以用 `--node` 换成你自己的节点。

## 数字怎么来的

2026 年 12 月 24 日 15:39（UTC），我们读取了 60 个 TRON 区块：从 89149395 到 89150575，每 20 个取一个。其中有 5,647 笔成功的 USDT 直接转账，4,292 笔正好消耗 64,285 能量，1,355 笔正好消耗 130,285 能量，没有出现其他数值。

2026 年 12 月 26 日，我们用同样的方法读取了 21:53（UTC）之前一小时的区块，从 89214456 到 89215636，每 20 个取一个。1,790 笔转账中，1,374 笔消耗 64,285 能量，416 笔消耗 130,285 能量，同样没有其他数值。

网络调整 USDT 合约的能量系数后，这些数字会变。所以工具每次都重新模拟，代码里没有写死的数值。

测试用例在 `test/cases.json`。Node.js、Python 和 Go 三个版本对每个用例必须给出相同的结果。

## 相关工具

- [tron-tx-verdict](https://github.com/Tronergy/tron-tx-verdict/blob/main/README.zh-CN.md)：已发出的交易是否最终确认，能不能安全地重新付款
- [tron-error-explainer](https://github.com/Tronergy/tron-error-explainer/blob/main/README.zh-CN.md)：TRON 报错是什么意思，下一步该做什么
- [tron-mock-node](https://github.com/Tronergy/tron-mock-node)：模拟 TRON 节点，用来测试超时、交易丢失和付款失败（英文）
- [tron-permissions](https://github.com/Tronergy/tron-permissions)：读取、生成和检查多签权限（英文）
- [tron-energy-price-history](https://github.com/Tronergy/tron-energy-price-history/blob/main/README.zh-CN.md)：65,000 能量每小时的租用价格，CSV 格式，每天更新
- [tron-energy-mcp](https://github.com/Tronergy/tron-energy-mcp/blob/main/README.zh-CN.md)：在 Claude、Codex 等 AI 助手里查看价格并订购能量，不需要账户

## 限制

- 估算只针对发送地址用单个签名直接调用 `transfer` 的情况。多签、`transferFrom` 和合约钱包的费用更高。
- 不加 `--from` 时，模拟使用一个持有 USDT 的公开地址。
- 从估算到转账之间，链上状态可能改变，例如接收地址转走了最后的 USDT。
- 租用价格是一个卖家的实时价格，这个卖家就是本工具的开发者 [Tronergy](https://tronergy.io/zh/)。建议和其他卖家比较。最少按 32,000 能量计费，租期 1 小时，不包含带宽。单次购买不需要账户；使用 API 需要账户和 TRX 余额。
- 会离开你电脑的数据：两个地址和金额会发给 TRON 节点；价格 API 只收到能量数量。

想在代码里租用能量，见[付款前租用能量](https://docs.tronergy.io/zh/docs/guides/payouts?utm_source=github&utm_medium=repository&utm_campaign=tron-usdt-fee)。本项目使用 MIT 许可证。本页译自[英文版](README.md)，如有出入，以英文版为准。
