// Credenciales de la nube, solo en memoria (nunca en disco). Se pierden al recargar la página.
let pending: { username: string; password: string } | null = null

export const setPendingLogin = (username: string, password: string) => {
    pending = { username, password }
}
export const peekPendingLogin = () => pending
export const clearPendingLogin = () => {
    pending = null
}