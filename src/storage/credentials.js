// Comptes stockés en localStorage (petit volume, lecture synchrone au boot →
// reconnexion auto sans attendre l'ouverture d'IndexedDB).
//
// Forme d'un compte :
//   xtream : { id, type: 'xtream', name, server, username, password }
//   m3u    : { id, type: 'm3u', name, url }
const ACCOUNTS_KEY = 'streamly.accounts.v1'
const ACTIVE_KEY = 'streamly.activeAccountId.v1'

export function listAccounts() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY)) ?? []
  } catch {
    return []
  }
}

function persistAccounts(accounts) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
}

export function getActiveAccount() {
  const id = localStorage.getItem(ACTIVE_KEY)
  if (!id) return null
  return listAccounts().find((a) => a.id === id) ?? null
}

export function setActiveAccount(id) {
  if (id) localStorage.setItem(ACTIVE_KEY, id)
  else localStorage.removeItem(ACTIVE_KEY)
}

// Ajoute ou met à jour un compte, et le rend actif.
export function saveAccount(account) {
  const withId = account.id
    ? account
    : { ...account, id: `acc_${Date.now().toString(36)}` }
  const accounts = listAccounts()
  const idx = accounts.findIndex((a) => a.id === withId.id)
  if (idx === -1) accounts.push(withId)
  else accounts[idx] = withId
  persistAccounts(accounts)
  setActiveAccount(withId.id)
  return withId
}

export function removeAccount(id) {
  persistAccounts(listAccounts().filter((a) => a.id !== id))
  if (localStorage.getItem(ACTIVE_KEY) === id) setActiveAccount(null)
}
