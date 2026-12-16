// Momento de celebración (14-dic-2026): al registrar un pago que deja
// una deuda o tarjeta en cero, la app celebra y PREGUNTA qué hacer
// con el mínimo liberado, con opciones calculadas en vivo. No asume
// nada: la elección se guarda como decisión de reciclaje de la
// persona (lib/freedMinimum). Cerrar sin escoger no cambia nada.
import { useEffect, useState } from 'react'
import apiClient from '../services/apiClient'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'
import { calculateAvalancheStrategy, SimulatableDebt } from '../lib/debt-strategies'
import { setFreedMinimumChoice, FreedMinimumChoice } from '../lib/freedMinimum'

interface Props {
  es: boolean
  name: string
  freedMonthly: number
  excludeId: string
  onClose: () => void
}

interface Options {
  nextDebt: { name: string; finishLabel: string; monthsEarlier: number } | null
  nextDebtMissingMinimums: boolean
  goal: { name: string; arriveLabel: string } | null
  loaded: boolean
}

export default function DebtFreedCelebration({ es, name, freedMonthly, excludeId, onClose }: Props) {
  const { user } = useAuthStore()
  const [opts, setOpts] = useState<Options>({ nextDebt: null, nextDebtMissingMinimums: false, goal: null, loaded: false })
  const [chosen, setChosen] = useState<FreedMinimumChoice | null>(null)

  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const monthLabel = (monthsFromNow: number) => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() + Math.ceil(monthsFromNow), 1)
    return d.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [debtsRes, cardsRes] = await Promise.all([
          apiClient.get('/api/debts').catch(() => ({ data: { data: [] } })),
          apiClient.get('/api/cards').catch(() => ({ data: { data: [] } })),
        ])
        const remaining: SimulatableDebt[] = [
          ...(debtsRes.data.data || [])
            .filter((d: any) => !d.card_id && Number(d.current_balance) > 0 && d.id !== excludeId)
            .map((d: any) => ({
              id: d.id, name: d.name, current_balance: Number(d.current_balance),
              interest_rate: Number(d.interest_rate) || 0, minimum_payment: Number(d.minimum_payment) || 0,
            })),
          ...(cardsRes.data.data || [])
            .filter((c: any) => c.card_type === 'credit' && Number(c.balance) > 0 && c.id !== excludeId)
            .map((c: any) => ({
              id: c.id, name: c.name || c.bank, current_balance: Number(c.balance),
              interest_rate: Number(c.apr) || 0, minimum_payment: Number(c.minimum_payment) || 0,
            })),
        ]
        let nextDebt: Options['nextDebt'] = null
        let missing = false
        if (remaining.length > 0) {
          missing = remaining.some(d => !(Number(d.minimum_payment) > 0))
          const ordered = [...remaining].sort((a, b) =>
            b.interest_rate - a.interest_rate || b.current_balance * b.interest_rate - a.current_balance * a.interest_rate)
          if (!missing && freedMonthly > 0) {
            const mins = remaining.reduce((s, d) => s + (d.minimum_payment || 0), 0)
            const without = calculateAvalancheStrategy(remaining, mins, { recycleFreedMinimums: false })
            const withFreed = calculateAvalancheStrategy(remaining, mins + freedMonthly, { recycleFreedMinimums: true })
            const finishes = withFreed.debts.every(d => d.payoffMonth > 0)
            if (finishes) {
              nextDebt = {
                name: ordered[0].name,
                finishLabel: monthLabel(withFreed.totalMonths),
                monthsEarlier: Math.max(0, without.totalMonths - withFreed.totalMonths),
              }
            }
          } else if (ordered[0]) {
            nextDebt = { name: ordered[0].name, finishLabel: '', monthsEarlier: 0 }
          }
        }

        let goal: Options['goal'] = null
        if (user?.id && freedMonthly > 0) {
          const { data } = await supabase.from('goals').select('*')
            .eq('profile_id', user.id).order('created_at', { ascending: false })
          const active = (data || []).filter((g: any) =>
            Number(g.current_amount) < Number(g.target_amount) && g.status !== 'completed')
          const hero = [...active].sort((a: any, b: any) =>
            (Number(b.current_amount) / Number(b.target_amount)) - (Number(a.current_amount) / Number(a.target_amount)))[0]
          if (hero) {
            const remainingAmt = Number(hero.target_amount) - Number(hero.current_amount)
            const created = hero.created_at ? new Date(hero.created_at) : null
            const weeks = created ? (Date.now() - created.getTime()) / (7 * 86400000) : 0
            const baseMonthly = Number(hero.current_amount) > 0 && weeks >= 1
              ? (Number(hero.current_amount) / weeks) * (52 / 12) : 0
            goal = { name: hero.name, arriveLabel: monthLabel(remainingAmt / (baseMonthly + freedMonthly)) }
          }
        }
        if (!cancelled) setOpts({ nextDebt, nextDebtMissingMinimums: missing, goal, loaded: true })
      } catch {
        if (!cancelled) setOpts(o => ({ ...o, loaded: true }))
      }
    })()
    return () => { cancelled = true }
  }, [excludeId, freedMonthly, user?.id])

  const choose = (c: FreedMinimumChoice) => {
    setFreedMinimumChoice(c)
    setChosen(c)
  }

  const optionBtn = (c: FreedMinimumChoice, title: string, detail: string) => (
    <button type="button" onClick={() => choose(c)} aria-pressed={chosen === c}
      className={`w-full text-left rounded-xl border p-4 transition ${chosen === c
        ? 'border-cyan-300 bg-cyan-300/15'
        : 'border-white/15 bg-[#0d2242] hover:border-cyan-300/50'}`}>
      <span className="block font-bold text-white">{title}</span>
      <span className="block text-sm text-slate-300 mt-1">{detail}</span>
    </button>
  )

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-[60] px-4 py-6"
      onClick={onClose} role="dialog" aria-modal="true"
      aria-label={es ? `Terminaste con ${name}` : `You finished ${name}`}>
      <div className="bg-[#132c4f] border border-amber-300/40 rounded-2xl shadow-xl w-full sm:max-w-md p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <p className="text-4xl text-center" aria-hidden="true">🎉</p>
        <h2 className="text-2xl font-extrabold text-white text-center mt-2">
          {es ? `¡Terminaste con ${name}!` : `You finished ${name}!`}
        </h2>
        {freedMonthly > 0 ? (
          <>
            <p className="text-slate-200 text-center mt-2">
              {es ? <>Liberaste <b className="text-green-300">{money(freedMonthly)}/mes</b>. ¿Qué quieres hacer con eso?</>
                  : <>You freed up <b className="text-green-300">{money(freedMonthly)}/mo</b>. What do you want to do with it?</>}
            </p>
            <p className="text-xs text-slate-400 text-center mt-1">
              {es ? 'La app no asume nada: decides tú, y queda guardado como tu decisión.'
                  : 'The app assumes nothing: you decide, and it is saved as your decision.'}
            </p>
            <div className="mt-5 space-y-3">
              {opts.nextDebt
                ? optionBtn('next-debt',
                    es ? `Atacar la siguiente deuda: ${opts.nextDebt.name}` : `Attack the next debt: ${opts.nextDebt.name}`,
                    opts.nextDebtMissingMinimums
                      ? (es ? 'Añade los mínimos que faltan y te calculo la fecha exacta.'
                            : 'Add the missing minimums and I will calculate the exact date.')
                      : opts.nextDebt.finishLabel
                        ? (es ? `Terminarías en ${opts.nextDebt.finishLabel}${opts.nextDebt.monthsEarlier > 0 ? `, ${opts.nextDebt.monthsEarlier} meses antes` : ''}.`
                              : `You would finish in ${opts.nextDebt.finishLabel}${opts.nextDebt.monthsEarlier > 0 ? `, ${opts.nextDebt.monthsEarlier} months sooner` : ''}.`)
                        : (es ? 'Ese dinero ataca la deuda de mayor interés.' : 'That money attacks the highest-interest debt.'))
                : opts.loaded
                  ? (
                    <div className="rounded-xl border border-green-400/40 bg-green-400/10 p-4">
                      <span className="block font-bold text-green-300">{es ? 'Sin más deudas 🎉' : 'No more debts 🎉'}</span>
                      <span className="block text-sm text-slate-300 mt-1">
                        {es ? 'No queda otra deuda que atacar.' : 'There is no other debt left to attack.'}
                      </span>
                    </div>
                  )
                  : <p className="text-sm text-slate-400 text-center">{es ? 'Calculando tus opciones…' : 'Calculating your options…'}</p>}
              {optionBtn('goal',
                opts.goal
                  ? (es ? `Llevarlo a mi meta: ${opts.goal.name}` : `Put it toward my goal: ${opts.goal.name}`)
                  : (es ? 'Llevarlo a mi meta' : 'Put it toward my goal'),
                opts.goal
                  ? (es ? `Llegarías en ${opts.goal.arriveLabel}.` : `You would reach it in ${opts.goal.arriveLabel}.`)
                  : (es ? 'Aún no tienes una meta activa; queda como tu decisión para cuando la crees.'
                        : 'You do not have an active goal yet; saved as your decision for when you create one.'))}
              {optionBtn('later',
                es ? 'Decidirlo luego' : 'Decide later',
                es ? 'Respira un mes. Nada se suma a nada hasta que decidas.'
                   : 'Breathe for a month. Nothing is added anywhere until you decide.')}
            </div>
            {chosen && (
              <p className="mt-4 text-sm text-green-300 text-center">
                {es ? '✅ Guardado según tu decisión. Puedes cambiarlo en Deudas o Metas.'
                    : '✅ Saved per your decision. You can change it in Debts or Goals.'}
              </p>
            )}
          </>
        ) : (
          <p className="text-slate-300 text-center mt-2">
            {es ? 'Esa deuda quedó en cero. Si tenía pago mínimo, regístralo en la próxima y te calculo cuánto liberaste.'
                : 'That debt is at zero. If it had a minimum payment, log it on the next one and I will calculate how much you freed up.'}
          </p>
        )}
        <button type="button" onClick={onClose}
          className="mt-5 w-full bg-amber-400 text-slate-900 font-bold px-4 py-2.5 rounded-lg hover:bg-amber-300">
          {chosen ? (es ? 'Listo' : 'Done') : (es ? 'Cerrar' : 'Close')}
        </button>
      </div>
    </div>
  )
}
