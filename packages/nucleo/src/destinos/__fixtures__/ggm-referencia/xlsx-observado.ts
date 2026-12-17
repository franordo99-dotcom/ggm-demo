// Un xlsx sintético "estilo Holistor" para probar `esquema-desde-xlsx`: otro orden de columnas
// (Importe y Cantidad antes de Porcen) y Porcen como texto con coma. Sin personas ni datos reales.
import { escribirXlsx, type CeldaXlsx } from '../../comun/xlsx-io'

const s = (v: string): CeldaXlsx => ({ t: 's', v })
const n = (v: number): CeldaXlsx => ({ t: 'n', v, z: '0.00' })

export function xlsxObservadoEstiloHolistor(): Uint8Array {
  return escribirXlsx([{
    nombre: 'Novedades',
    celdas: [
      [s('Legajo'), s('Conc'), s('Importe'), s('Cantidad'), s('Porcen')],
      [s('00000123'), s('002000'), null, n(12.5), null],
      [s('00000123'), s('007000'), n(45000), null, null],
      [s('00000045'), s('010000'), null, n(2), null],
      [s('00000045'), s('019000'), null, null, s('10,00')],
    ],
  }])
}
