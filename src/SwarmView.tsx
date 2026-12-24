import { Workflow } from 'lucide-react'
import type { Chat } from './state'
import './swarm.css'

export function SwarmSwitch({ chat, toggle }: { chat: Chat; toggle: () => void }) {
  const supported = chat.agyConfig?.swarm === true
  return (
    <>
      <div className="ultraLine agy-swarm">
        <Workflow /> Swarm
        <button
          role="switch"
          aria-label="Swarm for next task"
          aria-describedby="swarm-quota"
          aria-checked={!!chat.swarmArmed}
          className="switch"
          disabled={!supported && !chat.swarmArmed}
          onClick={toggle}
        />
      </div>
      <small id="swarm-quota">
        {supported
          ? 'Uses additional Antigravity subscription quota. Applies to the next task only.'
          : 'The native runtime has not reported /swarm for this session.'}
      </small>
    </>
  )
}

const statuses = {
  running: 'CLI request in progress',
  done: 'CLI request completed',
  stopped: 'CLI request cancelled',
  failed: 'CLI request failed',
  interrupted: 'CLI request interrupted',
}

export function SwarmPanel({
  chat,
  blocked,
  open,
  stop,
}: {
  chat: Chat
  blocked?: string
  open: () => void
  stop?: () => void
}) {
  return (
    <section className="agy-swarm-panel" aria-label="Antigravity Swarm Board">
      <h3>
        <Workflow /> Antigravity Swarm
      </h3>
      {chat.swarmRequest && <p role="status">{statuses[chat.swarmRequest]}</p>}
      <p>View the coordinator, roster, worker conversations and messages in the native board.</p>
      <button className="row" disabled={!!blocked} onClick={open}>
        Open native board <kbd>Alt+S</kbd>
      </button>
      {blocked && <p role="status">{blocked}</p>}
      {chat.issues?.swarm && (
        <p className="ownerIssue" role="alert">
          {chat.issues.swarm}
        </p>
      )}
      {stop && (
        <button className="row" onClick={stop}>
          Cancel CLI request
        </button>
      )}
      <p>
        Antigravity controls worker state and actions in the terminal. If it asks you to trust the workspace,
        choose there, then press Alt+S again.
      </p>
    </section>
  )
}
