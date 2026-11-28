/** Business contract tests inspect the actual form select, not the Radix button. */
export function nativeSelectBridge(trigger: HTMLElement): HTMLSelectElement {
  const native = trigger
    .closest('.form-field')
    ?.querySelector('[data-slot="select-native-bridge"]')
  if (!(native instanceof HTMLSelectElement)) {
    throw new Error(`Missing native select bridge for ${trigger.id}`)
  }
  return native
}
