import { useSyncExternalStore } from 'react'

export type MascotVariant = 'robot' | 'cat' | 'fox' | 'owl'

export interface AssistantAppearance {
  mascot: MascotVariant
  effects: boolean
}

export const ASSISTANT_APPEARANCE_KEY = 'agentra-assistant-appearance'
export const DEFAULT_ASSISTANT_APPEARANCE: AssistantAppearance = {
  mascot: 'robot',
  effects: true,
}

const listeners = new Set<() => void>()
let memory: AssistantAppearance | null = null
let cachedRaw: string | null | undefined
let cachedValue = DEFAULT_ASSISTANT_APPEARANCE

function parse(raw: string | null): AssistantAppearance {
  if (!raw) return DEFAULT_ASSISTANT_APPEARANCE
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      return DEFAULT_ASSISTANT_APPEARANCE
    const record = value as Record<string, unknown>
    return {
      mascot:
        record.mascot === 'cat' ||
        record.mascot === 'fox' ||
        record.mascot === 'owl'
          ? record.mascot
          : 'robot',
      effects: typeof record.effects === 'boolean' ? record.effects : true,
    }
  } catch {
    return DEFAULT_ASSISTANT_APPEARANCE
  }
}

export function assistantAppearance(): AssistantAppearance {
  if (memory) return memory
  let raw: string | null
  try {
    raw = localStorage.getItem(ASSISTANT_APPEARANCE_KEY)
  } catch {
    return DEFAULT_ASSISTANT_APPEARANCE
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cachedValue = parse(raw)
  }
  return cachedValue
}

export function setAssistantAppearance(
  change: Partial<AssistantAppearance>,
): void {
  const next = { ...assistantAppearance(), ...change }
  memory = next
  try {
    localStorage.setItem(ASSISTANT_APPEARANCE_KEY, JSON.stringify(next))
    memory = null
  } catch {
    // A blocked storage area must not prevent changing this tab's appearance.
  }
  for (const listener of [...listeners]) listener()
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== ASSISTANT_APPEARANCE_KEY) return
  try {
    if (event.storageArea && event.storageArea !== localStorage) return
  } catch {
    return
  }
  memory = null
  cachedRaw = undefined
  for (const listener of [...listeners]) listener()
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

export function useAssistantAppearance(): AssistantAppearance {
  return useSyncExternalStore(
    subscribe,
    assistantAppearance,
    () => DEFAULT_ASSISTANT_APPEARANCE,
  )
}

export function resetAssistantAppearanceForTests(): void {
  memory = null
  cachedRaw = undefined
  cachedValue = DEFAULT_ASSISTANT_APPEARANCE
}
