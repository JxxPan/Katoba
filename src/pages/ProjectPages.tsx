import { Btn, Card, H } from '../components/ui';
import { useApp } from '../store';

type ProjectPageId = 'about' | 'contact' | 'bug' | 'community' | 'privacy' | 'terms';

const ISSUE_URL = 'https://github.com/JxxPan/Katoba/issues/new';

const pages: Record<ProjectPageId, { title: string; subtitle: string; paragraphs: string[] }> = {
  about: {
    title: 'О проекте Katoba',
    subtitle: 'Платформа для системного изучения японского языка и подготовки к JLPT.',
    paragraphs: [
      'Katoba объединяет учебные курсы, тематическую подготовку по уровням N5–N1, практику в экзаменационных форматах и инструменты для работы с японским языком.',
      'Для повторения изученного предусмотрен Smart Review, а профиль помогает отслеживать сохранённые результаты и учебный прогресс.',
      'Проект развивается постепенно. Доступность материалов и функций может различаться в зависимости от уровня и наполненности учебной базы.',
    ],
  },
  contact: {
    title: 'Связаться с командой',
    subtitle: 'Вопросы, предложения и сообщения о проблемах.',
    paragraphs: [
      'Публичный канал обратной связи проекта — раздел Issues в репозитории Katoba. Опишите вопрос или предложение, укажите страницу сайта и шаги, которые привели к проблеме.',
      'Не прикладывайте пароли, токены авторизации, платёжные данные и другую личную или секретную информацию.',
    ],
  },
  bug: {
    title: 'Сообщить об ошибке',
    subtitle: 'Помогите сделать Katoba надёжнее.',
    paragraphs: [
      'В сообщении укажите адрес страницы, устройство и браузер, ожидаемое поведение и то, что произошло фактически.',
      'Если ошибка повторяется, перечислите шаги для её воспроизведения. Перед отправкой удалите из описания персональные данные и секреты.',
    ],
  },
  community: {
    title: 'Сообщество Katoba',
    subtitle: 'Раздел сообщества пока развивается.',
    paragraphs: [
      'Публичная статистика участников и общие рейтинги пока не подключены. Мы не показываем вымышленные значения и не публикуем личный учебный прогресс пользователей.',
      'Предложения о форматах сообщества можно отправить через публичный канал обратной связи.',
    ],
  },
  privacy: {
    title: 'Политика конфиденциальности',
    subtitle: 'Документ требует завершения и юридической проверки.',
    paragraphs: [
      'Эта страница пока не является опубликованной политикой конфиденциальности и не должна восприниматься как полный перечень целей, оснований, сроков хранения и получателей данных.',
      'До публикации окончательного документа не отправляйте через обратную связь пароли, платёжные реквизиты, токены или другие чувствительные сведения.',
    ],
  },
  terms: {
    title: 'Условия использования',
    subtitle: 'Документ требует завершения и юридической проверки.',
    paragraphs: [
      'Эта страница пока не является окончательной офертой или полными условиями использования Katoba.',
      'Правила доступа к материалам, ограничения функций, Premium, платежи, возвраты и порядок разрешения споров должны быть описаны в отдельной проверенной редакции до полноценного запуска соответствующих услуг.',
    ],
  },
};

export default function ProjectPages({ page }: { page: ProjectPageId }) {
  const { go } = useApp();
  const data = pages[page] ?? pages.about;
  const hasFeedback = page === 'contact' || page === 'bug' || page === 'community';
  return <div className="mx-auto max-w-3xl space-y-4">
    <Card>
      <H sub={data.subtitle}>{data.title}</H>
      <div className="space-y-3 text-sm leading-6 text-slate-700">
        {data.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </div>
      {hasFeedback && <div className="mt-5 flex flex-wrap gap-2">
        <a href={ISSUE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">
          {page === 'bug' ? 'Описать ошибку' : page === 'community' ? 'Предложить идею' : 'Открыть обратную связь'}
        </a>
      </div>}
      {(page === 'privacy' || page === 'terms') && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Статус: публикация документа не завершена. Ссылку на эту страницу нельзя считать подтверждением юридической готовности сайта.</p>}
    </Card>
    <div className="flex flex-wrap gap-2">
      <Btn kind="ghost" onClick={() => go('home')}>← На главную</Btn>
      <Btn kind="ghost" onClick={() => go('tools')}>Инструменты</Btn>
    </div>
  </div>;
}
