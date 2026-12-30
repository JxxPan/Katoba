import { Question } from '../data/catalog';
import { Btn, Card } from './ui';

interface P { q: Question; n: number; total: number; picked: number | null; submitted: boolean; hideAnalysis?: boolean; onPick: (i: number) => void; onSubmit: () => void }
export default function QuestionCard({ q, n, total, picked, submitted, hideAnalysis, onPick, onSubmit }: P) {
  const open = submitted && !hideAnalysis;
  return <Card>
    <div className="mb-2 text-xs text-slate-500">Вопрос {n} из {total} · {q.section}</div>
    <p className="mb-4 text-lg font-medium">{q.prompt}</p>
    <div className="grid gap-2">{q.options.map((o, k) => {
      const c = open ? (k === q.correct ? 'border-emerald-500 bg-emerald-50' : k === picked ? 'border-rose-500 bg-rose-50' : 'border-slate-200') : picked === k ? 'border-rose-600 bg-rose-50' : 'border-slate-200';
      return <button key={k} type="button" aria-pressed={picked === k} disabled={submitted} onClick={() => onPick(k)} className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-left ${c}`}><span className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-sm font-semibold">{k + 1}</span>{o}{open && (k === q.correct || k === picked) && <span className="ml-auto pl-2 font-bold"><span aria-hidden="true">{k === q.correct ? '✓' : '✗'}</span><span className="sr-only">{k === q.correct ? ' Верный ответ' : ' Ваш ответ, неверный'}</span></span>}</button>;
    })}</div>
    <div className="mt-4"><Btn disabled={picked == null || submitted} onClick={onSubmit}>{submitted ? 'Ответ отправлен' : 'Отправить ответ'}</Btn></div>
    {submitted && hideAnalysis && <p className="mt-4 text-sm text-slate-500">Разбор откроется после завершения экзамена.</p>}
    {open && <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
      <div><b className="text-emerald-700">Почему верен вариант {q.correct + 1}.</b> {q.why}</div>
      <div><b>Почему не подходят остальные.</b><ul className="mt-1 list-disc pl-5">{q.options.map((_, k) => k !== q.correct && <li key={k}>Вариант {k + 1}: {q.whyNot[k]}</li>)}</ul></div>
      <div><b className="text-rose-700">Совет преподавателя.</b> {q.tip}</div>
    </div>}
    <p role="status" className="sr-only">{open ? (picked === q.correct ? 'Ответ верный.' : `Ответ неверный. Верный вариант ${q.correct + 1}.`) : submitted ? 'Ответ отправлен.' : ''}</p>
  </Card>;
}
