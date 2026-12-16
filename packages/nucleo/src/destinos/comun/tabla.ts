// Tabla plana en memoria: lo que leen y escriben los generadores y lectores antes de pasar a xlsx o txt.
// El núcleo no toca archivos: la app (o los tests) convierten TablaPlana <-> xlsx.
export type Celda = string | number | null

export interface TablaPlana {
  encabezados: string[]
  filas: Celda[][]
}
