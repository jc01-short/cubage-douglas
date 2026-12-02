import { Plugin } from "@opencode/plugin"

const NVIDIA_HOST = "integrate.api.nvidia.com"
const MIN_INTERVAL_MS = 2500

let queue = Promise.resolve()
let nextRequestAt = 0

function sleep(milliseconds: number) {
  return new Promise<void>(resolve => setTimeout(resolve, milliseconds))
}

function isNvidiaRequest(request: Request) {
  try {
    return new URL(request.url).hostname === NVIDIA_HOST
  } catch {
    return false
  }
}

async function waitForTurn() {
  const scheduled = queue.then(async () => {
    const wait = Math.max(0, nextRequestAt - Date.now())
    if (wait > 0) await sleep(wait)
    nextRequestAt = Date.now() + MIN_INTERVAL_MS
  })

  queue = scheduled.catch(() => {})
  await scheduled
}

export default Plugin.define({
  id: "nvidia-throttle",

  async setup(ctx) {
    const registration = await ctx.session.hook("http.request", async event => {
      if (!isNvidiaRequest(event.request)) return
      await waitForTurn()
    })

    console.log(`[nvidia-throttle] actif : intervalle minimum de ${MIN_INTERVAL_MS} ms pour ${NVIDIA_HOST}`)
    return () => registration.dispose()
  },
})
