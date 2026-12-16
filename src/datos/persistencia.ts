// Copia del estado del boceto en localStorage. Siempre envuelta en try/catch: con doble clic sobre
// un .html algunos navegadores (modo privado, políticas) bloquean el almacenamiento.
// En D1 el repositorio en memoria usa esto para guardar y restaurar los datos del demo.
const PREFIJO = 'ggm-demo:'

export function leer<T>(clave: string, porDefecto: T): T {
  try {
    const crudo = window.localStorage.getItem(PREFIJO + clave)
    return crudo === null ? porDefecto : (JSON.parse(crudo) as T)
  } catch {
    return porDefecto
  }
}

export function guardar(clave: string, valor: unknown): boolean {
  try {
    window.localStorage.setItem(PREFIJO + clave, JSON.stringify(valor))
    return true
  } catch {
    return false
  }
}

/** "Reiniciar demo": borra todo lo del boceto (y solo lo del boceto). */
export function reiniciarTodo(): boolean {
  try {
    const claves: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k && k.startsWith(PREFIJO)) claves.push(k)
    }
    claves.forEach((k) => window.localStorage.removeItem(k))
    return true
  } catch {
    return false
  }
}
