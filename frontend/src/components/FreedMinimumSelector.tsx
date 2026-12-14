// Selector visible: «Cuando muera una deuda, ¿qué haces con su
// mínimo?» La app pregunta; no asume. Sin elección previa queda
// «Decidirlo luego» y las proyecciones no reciclan ese dinero.
import type { FreedMinimumChoice } from '../lib/freedMinimum'

interface Props {
  es: boolean
  choice: FreedMinimumChoice
  onChange: (c: FreedMinimumChoice) => void
}

export default function FreedMinimumSelector({ es, choice, onChange }: Props) {
  const options: { value: FreedMinimumChoice; label: string }[] = [
    { value: 'next-debt', label: es ? 'Atacar la siguiente deuda' : 'Attack the next debt' },
    { value: 'goal', label: es ? 'Llevarlo a mi meta' : 'Put it toward my goal' },
    { value: 'later', label: es ? 'Decidirlo luego' : 'Decide later' },
  ]
  return (
    <div>
      <p className="text-sm font-semibold text-white">
        {es ? 'Cuando muera una deuda, ¿qué haces con su mínimo?' : 'When a debt dies, what do you do with its minimum?'}
      </p>
      <p className="text-xs text-slate-400 mt-1">
        {choice === 'later'
          ? (es ? 'Sin reciclar, porque aún no decides: cada deuda muere con su mínimo y ese dinero no se suma a nada.'
                : 'Not rolled over, because you have not decided yet: each debt dies on its own minimum and that money is not added anywhere.')
          : choice === 'next-debt'
            ? (es ? 'Según tu decisión: el mínimo liberado ataca la siguiente deuda.'
                  : 'Per your decision: the freed minimum attacks the next debt.')
            : (es ? 'Según tu decisión: el mínimo liberado va a tu meta, no a otra deuda.'
                  : 'Per your decision: the freed minimum goes to your goal, not to another debt.')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="group"
        aria-label={es ? 'Destino del mínimo liberado' : 'Where the freed minimum goes'}>
        {options.map(o => (
          <button key={o.value} type="button" onClick={() => onChange(o.value)}
            aria-pressed={choice === o.value}
            className={choice === o.value
              ? 'px-3 py-2 rounded-lg bg-cyan-300 text-[#081426] text-sm font-bold'
              : 'px-3 py-2 rounded-lg bg-white/10 text-white text-sm hover:bg-white/20'}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
