# tron-usdt-fee: сколько будет стоить перевод USDT TRC-20

[English](README.md) | [简体中文](README.zh-CN.md) | Русский

В декабре 2026 года перевод USDT в сети TRON (Трон) тратит **64 285 энергии**, если у получателя уже есть USDT, и **130 285**, если USDT у него нет. Продавцы энергии округляют это до 65 000 и 131 000. Без энергии отправитель сжигает **6,4285 или 13,0285 TRX**: сеть берёт 100 sun за единицу. Ещё 0,345 TRX уходит на bandwidth (трафик сети), если бесплатного лимита не осталось. Последний раз мы сверяли эти числа с блоками 26 декабря 2026 года, [как именно](#откуда-эти-числа).

Утилита проверяет, какой случай у вашего получателя. Она моделирует этот самый перевод на узле TRON, вычитает энергию, которая уже есть у отправителя, и говорит, что выгоднее: сжечь TRX, арендовать энергию или ничего не делать. API-ключ, кошелёк и подпись не нужны.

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

Это реальный ответ от 26 декабря 2026 года. Утилита пишет по-английски. Здесь сказано: у получателя нет USDT, нужно 130 285 энергии, сжигание обойдётся в 13,0285 TRX, аренда стоила тогда 2,771 TRX. Цена аренды меняется в течение дня, поэтому перед решением запустите команду ещё раз.

[Запустить в браузере через StackBlitz](https://stackblitz.com/github/Tronergy/tron-usdt-fee), аккаунт не нужен.

## Node.js, Python и Go

| Язык | Запустить сразу | Подключить в коде |
| --- | --- | --- |
| Node.js 20+ | `npx tron-usdt-fee RECIPIENT` | `npm install tron-usdt-fee` |
| Python 3.9+ | `uvx --from git+https://github.com/Tronergy/tron-usdt-fee tron-usdt-fee RECIPIENT` | `pip install git+https://github.com/Tronergy/tron-usdt-fee` |
| Go 1.22+ | `go run github.com/Tronergy/tron-usdt-fee/cmd/tron-usdt-fee@latest RECIPIENT` | `go get github.com/Tronergy/tron-usdt-fee` |

`RECIPIENT` — адрес получателя. Параметры у всех трёх версий одинаковые: `--from SENDER`, `--amount 25`, `--node URL`, `--price-api URL`. Node.js и Python выводят JSON с ключом `--json`, Go выводит его всегда. В Go параметры пишутся перед адресом.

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

## Что означает совет

| `advice` | Значение |
| --- | --- |
| `ENOUGH_ENERGY` | У отправителя уже хватает энергии, аренда не нужна |
| `BURN` | Не хватает совсем немного. Сжечь TRX стоит столько же или меньше, аренда не нужна |
| `RENT` | Аренда стоит меньше, чем сжигание |
| `NO_PRICE` | Цену аренды прочитать не удалось. Расчёт сжигания всё равно верен |

## Заказать энергию без аккаунта

Если совет `RENT`, энергию можно купить у нас, в Tronergy, одним платежом в TRX. Подставьте в ссылку свои адреса:

```text
https://dash.tronergy.io/buy?lang=ru#from=SENDER&to=RECIPIENT
```

Магазин проверит получателя, выберет 65 000 или 131 000 энергии и покажет цену. Пока вы не создали платёж, заказа нет.

То же самое умеет ИИ-ассистент, если подключить наш MCP-сервер `https://docs.tronergy.io/mcp`. Инструмент `create_energy_order` создаёт в чате неоплаченный заказ и возвращает точную сумму и страницу оплаты. Шаги: [заказ энергии в чате](https://docs.tronergy.io/ru/docs/guides/order-in-chat).

- `SENDER` — ваш кошелёк с USDT. Энергия придёт на него.
- Отправьте точную сумму один раз и со своего кошелька, а не с биржи.
- Не отправляйте USDT, пока энергия не пришла. Потом она действует один час.
- Приватный ключ и seed-фраза для этого не нужны никому.

Подробнее о комиссии: [сколько стоит перевод USDT TRC-20](https://tronergy.io/ru/usdt-trc20-fee) и [почему TRX сгорели после аренды энергии](https://tronergy.io/ru/trx-burned-after-renting-energy).

## Четыре ошибки, от которых защищает утилита

1. **Взять `energy_used` из неудачного моделирования.** Если у отправителя мало USDT, `triggerconstantcontract` всё равно отвечает `"result": {"result": true}` и `energy_used: 8624`. О неудаче говорят только `"message": "REVERT opcode executed"` и `"ret": "FAILED"`. Код, который смотрит лишь на `result.result`, ставит слишком низкий лимит комиссии, и настоящий перевод падает с `OUT_OF_ENERGY`. Эта утилита в таком случае сообщает об ошибке.
2. **Проверять, новый ли адрес.** Важно другое: есть ли у получателя USDT сейчас. Если он вывел все USDT, перевод ему снова стоит 130 285 энергии.
3. **Считать `fee_limit` по недостающей энергии.** Лимит покрывает всю энергию вызова, в том числе арендованную и полученную за стейкинг. `feeLimitSun` равен 30 TRX или всей энергии плюс 10%, если это больше. С более жёстким лимитом перевод упадёт, если получатель успеет вывести все USDT и понадобится 130 285 энергии. Это верхняя граница, а не цена.
4. **Слать параллельные запросы в TronGrid без ключа.** 24 декабря 2026 года после нескольких быстрых запросов мы получили «request credit rate exceeded» и блокировку на 5 секунд. По умолчанию утилита работает с публичным узлом PublicNode. Свой узел задаётся через `--node`.

## Откуда эти числа

24 декабря 2026 года в 15:39 UTC мы прочитали 60 блоков TRON, каждый двадцатый с 89149395 по 89150575. В них 5 647 успешных прямых переводов USDT: 4 292 потратили ровно 64 285 энергии, 1 355 ровно 130 285. Других значений не было.

26 декабря 2026 года мы повторили это для часа до 21:53 UTC, каждый двадцатый блок с 89214456 по 89215636. Из 1 790 переводов 1 374 потратили 64 285 энергии и 416 потратили 130 285. Других значений снова не было.

Числа изменятся, если сеть поменяет коэффициент энергии для контракта USDT. Поэтому утилита каждый раз моделирует перевод заново, готовых чисел в коде нет.

Тестовые случаи лежат в `test/cases.json`. Версии для Node.js, Python и Go обязаны отвечать на них одинаково.

## Ограничения

- Расчёт верен для прямого `transfer` с одной подписью отправителя. Мультиподпись, `transferFrom` и кошельки-контракты стоят дороже.
- Без `--from` моделирование идёт от публичного адреса, на котором есть USDT.
- Между расчётом и переводом состояние сети может измениться: например, получатель потратит последние USDT.
- Цена аренды — это текущая цена одного продавца, [Tronergy](https://tronergy.io/ru/). Мы же и сделали эту утилиту, поэтому сравните цену с другими. Минимальный объём в счёте — 32 000 энергии, аренда длится один час, bandwidth в неё не входит. Разовая покупка возможна без аккаунта, для API нужен аккаунт с балансом в TRX.
- Что уходит с вашего компьютера: узел TRON получает оба адреса и сумму, API цен получает только объём энергии.

## Другие наши инструменты

- [tron-tx-verdict](https://github.com/Tronergy/tron-tx-verdict/blob/main/README.ru.md): окончательна ли отправленная транзакция и можно ли платить ещё раз
- [tron-error-explainer](https://github.com/Tronergy/tron-error-explainer/blob/main/README.ru.md): что означает ошибка TRON и что делать дальше
- [tron-energy-price-history](https://github.com/Tronergy/tron-energy-price-history/blob/main/README.ru.md): почасовые цены аренды 65 000 энергии в CSV
- [tron-energy-mcp](https://github.com/Tronergy/tron-energy-mcp/blob/main/README.ru.md): цена и заказ энергии из ИИ-ассистента, без аккаунта
- [tron-mock-node](https://github.com/Tronergy/tron-mock-node) и [tron-permissions](https://github.com/Tronergy/tron-permissions): имитация узла для тестов и права мультиподписи (на английском)

Как арендовать энергию из кода: [аренда энергии перед каждой выплатой](https://docs.tronergy.io/ru/docs/guides/payouts?utm_source=github&utm_medium=repository&utm_campaign=tron-usdt-fee). Лицензия MIT. Если перевод расходится с [английской версией](README.md), верна английская.
