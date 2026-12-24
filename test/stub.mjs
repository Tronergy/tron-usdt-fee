import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'

export const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))

/** A TRON node and price API that answer with one case. Fails the request when the question is wrong. */
export async function serve(example) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://stub')
    let text = ''
    for await (const chunk of request) text += chunk
    const body = text ? JSON.parse(text) : {}
    let answer = null
    if (url.pathname === '/price') answer = url.search === `?${example.priceQuery}` ? example.price : null
    if (url.pathname === '/wallet/getchainparameters') answer = example.chain
    if (url.pathname === '/wallet/getaccountresource' && body.address === example.from) answer = example.resources
    if (body.function_selector === 'balanceOf(address)') answer = example.balance
    if (body.function_selector === 'transfer(address,uint256)') {
      const right = !example.transferParameter || body.parameter === example.transferParameter
      answer = right && (!example.from || body.owner_address === example.from) ? example.transfer : null
    }
    response.writeHead(answer ? 200 : 503, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  return { node: base, priceApi: `${base}/price`, close: () => server.close() }
}
