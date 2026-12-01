import Button from '../components/Button'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'

/** Заглушка для страниц, которые ещё не реализованы. */
export default function NotFoundPage() {
  return (
    <>
      <SiteHeader />
      <main style={{ padding: '80px var(--gutter)', textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 29 }}>Страница не найдена</h1>
        <p style={{ color: 'var(--muted)', margin: '12px 0 24px' }}>
          Этот раздел ещё в разработке или адрес введён неверно.
        </p>
        <Button to="/">На главную</Button>
      </main>
      <SiteFooter />
    </>
  )
}
