// La traza de un importe, para leer: regla y versión, condición, fórmula, cada variable con su valor y su fuente,
// y el resultado antes y después del redondeo ("por qué llegué a tal número").
import { describirFuente, expresionConValores, type TrazaCalculo } from '../../packages/nucleo/src/calculo'
import { Badge } from '../components/ui/badge'

export function TrazaDetalle({ traza: t }: { traza: TrazaCalculo }) {
  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs" data-traza={t.id}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-800">{t.regla} <span className="font-normal text-slate-500">v{t.version}</span></span>
        {t.reglaTipo === 'importar_resultado' && <Badge variant="ambar">Importada de la calculadora del estudio</Badge>}
        {t.conceptoSalida ? <Badge variant="verde">Escribe en {t.conceptoSalida}</Badge> : <Badge variant="outline">Auxiliar: no se escribe</Badge>}
      </div>
      {t.condicion && (
        <p>
          <span className="font-medium text-slate-600">Condición:</span> <code className="font-mono">{t.condicion}</code> → <strong className={t.condicionCumplida ? 'text-emerald-700' : 'text-red-700'}>{t.condicionCumplida ? 'se cumple' : 'no se cumple'}</strong>
        </p>
      )}
      <p><span className="font-medium text-slate-600">Fórmula:</span> <code className="font-mono">{t.expresion}</code></p>
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="px-2 py-1 font-medium">Variable</th><th className="px-2 py-1 font-medium">Valor</th><th className="px-2 py-1 font-medium">Fuente</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {t.variables.map((v) => (
              <tr key={v.nombre}>
                <td className="px-2 py-1 font-mono whitespace-nowrap">{v.nombre}</td>
                <td className="px-2 py-1 tabular-nums whitespace-nowrap">{v.valor}</td>
                <td className="px-2 py-1 text-slate-600">{describirFuente(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p><span className="font-medium text-slate-600">Con valores:</span> <code className="font-mono">{expresionConValores(t)}</code></p>
      <p>
        <span className="font-medium text-slate-600">Resultado:</span> <code className="font-mono">{t.resultadoSinRedondear}</code> sin redondear → <strong className="tabular-nums">{t.resultadoTexto}</strong>{' '}
        <span className="text-slate-500">({t.redondeo.decimales} decimales, {t.redondeo.modo.replace('_', ' ')})</span>
      </p>
    </div>
  )
}
