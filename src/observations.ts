import { Worker } from 'node:worker_threads'
import type { Git } from './shared'
function job(cwd: string, review: 'turn' | 'branch' | 'status', paths?: string[]) {
  const worker = new Worker(new URL('./review-worker.mjs', import.meta.url), {
    workerData: { cwd, review, paths },
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 128 },
  })
  let ready = false
  const result = new Promise<Git>((resolve) => {
    const fail = () =>
      resolve({ branch: '', changes: [], note: 'No reliable snapshot available for this comparison.' })
    worker.once('error', fail)
    worker.once('exit', fail)
    worker.on('message', (msg) => {
      if (msg === 'ready') ready = true
      else resolve(msg)
    })
  }).finally(() => void worker.terminate())
  return {
    result,
    check() {
      if (!ready) void worker.terminate()
    },
    finish() {
      worker.postMessage('done')
      return result
    },
    cancel() {
      void worker.terminate()
    },
  }
}
export function overview(cwd: string, branch = false, paths?: string[]) {
  return job(cwd, branch ? 'branch' : 'status', paths).result
}
const turns = new Map<string, ReturnType<typeof job>>()
export function track(cwd: string, id: string) {
  turns.get(id)?.cancel()
  turns.set(id, job(cwd, 'turn'))
}
export function cancel(id: string) {
  turns.get(id)?.cancel()
  turns.delete(id)
}
export function initialized(id: string) {
  turns.get(id)?.check()
}
export async function finish(id: string, send: (value: Git) => void) {
  const task = turns.get(id)
  if (!task) return
  task.check()
  const value = await task.finish()
  if (task === turns.get(id)) {
    turns.delete(id)
    send(value)
  }
}
