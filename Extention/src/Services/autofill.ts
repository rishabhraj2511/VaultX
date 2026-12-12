import { matchesSite, type Login } from './model.ts'

export interface Target {
  tabId: number
  origin: string
}
export async function currentSite(): Promise<Target | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.url || tab.id === undefined) return null
  const url = new URL(tab.url)
  return url.protocol === 'https:' ? { tabId: tab.id, origin: url.origin } : null
}

// Chrome serializes this isolated function. It must not reference module state.
export function fillForm(origin: string, username: string, password: string) {
  if (window !== window.top || location.protocol !== 'https:' || location.origin !== origin) return false
  const visible = (el: HTMLInputElement) => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return (
      !el.disabled &&
      !el.readOnly &&
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility === 'visible' &&
      Number(style.opacity) > 0
    )
  }
  const passwords = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[type="password"]'),
  ).filter(visible)
  if (passwords.length !== 1 || passwords[0].autocomplete.includes('new-password')) return false
  const field = passwords[0]
  const form = field.form
  if (
    !form ||
    new URL(form.action, location.href).origin !== origin ||
    form.querySelector('[formaction]') ||
    field.hasAttribute('formaction')
  )
    return false
  const candidates = Array.from(form.querySelectorAll<HTMLInputElement>('input')).filter(
    (el) =>
      el.form === form &&
      ['email', 'text', 'tel'].includes(el.type) &&
      visible(el) &&
      !el.autocomplete.includes('one-time-code') &&
      !!(el.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING),
  )
  const user =
    candidates.find(
      (el) =>
        el.autocomplete.includes('username') ||
        el.type === 'email' ||
        /user|login|email/i.test(el.name + ' ' + el.id),
    ) ?? (candidates.length === 1 ? candidates[0] : undefined)
  const set = (el: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  if (user && username) set(user, username)
  if (
    !field.isConnected ||
    field.form !== form ||
    !visible(field) ||
    field.type !== 'password' ||
    new URL(form.action, location.href).origin !== origin
  )
    return false
  set(field, password)
  return true
}

export async function fill(target: Target, item: Login) {
  const active = await currentSite()
  if (
    !active ||
    active.tabId !== target.tabId ||
    active.origin !== target.origin ||
    !matchesSite(item, target.origin)
  )
    throw new Error('The active website changed. Reopen VaultX on the saved site.')
  const results = await chrome.scripting.executeScript({
    target: { tabId: target.tabId, frameIds: [0] },
    world: 'ISOLATED',
    func: fillForm,
    args: [target.origin, item.username, item.password],
  })
  if (!results[0]?.result) throw new Error('No matching sign-in form. You can copy this login manually.')
}

export function fillCodeField(origin: string, code: string) {
  if (window !== window.top || location.protocol !== 'https:' || location.origin !== origin) return false
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input')).filter((el) => {
    const r = el.getBoundingClientRect()
    return (
      r.width &&
      r.height &&
      !el.disabled &&
      !el.readOnly &&
      ['text', 'tel', 'number'].includes(el.type) &&
      getComputedStyle(el).visibility === 'visible' &&
      Number(getComputedStyle(el).opacity) > 0 &&
      (el.autocomplete === 'one-time-code' ||
        /otp|verification[_ -]?code|one[_ -]?time/i.test(el.id + ' ' + el.name + ' ' + el.className)) &&
      (!el.form ||
        (new URL(el.form.action, location.href).origin === origin &&
          !el.form.querySelector('[formaction]')))
    )
  })
  if (
    inputs.length !== 1 &&
    !(
      inputs.length === code.length &&
      inputs.every((el) => el.maxLength === 1 && el.form === inputs[0].form)
    )
  )
    return false
  if (inputs.length === 1 && inputs[0].maxLength > 0 && inputs[0].maxLength < code.length) return false
  inputs.forEach((el, i) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      el,
      inputs.length === 1 ? code : code[i],
    )
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  return true
}
export async function fillCode(target: Target, code: string) {
  const active = await currentSite()
  if (
    !active ||
    target.tabId !== active.tabId ||
    target.origin !== active.origin ||
    !/^\d{4,8}$/.test(code)
  )
    throw new Error('The active site changed. Open VaultX again.')
  const response = await chrome.scripting.executeScript({
    target: { tabId: target.tabId, frameIds: [0] },
    world: 'ISOLATED',
    func: fillCodeField,
    args: [target.origin, code],
  })
  if (!response[0]?.result) throw new Error('No suitable verification field found.')
}
