import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import LanguageToggle from '../components/LanguageToggle'

export default function Settings() {
  const { user, logout } = useAuthStore()
  const { t, language } = useLanguage()

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-4xl font-bold text-white mb-8">
        {t('settings.title')}
      </h1>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4 text-white">{t('settings.profile')}</h2>
        {!user ? (
          <p className="text-slate-400">{t('settings.noProfile')}</p>
        ) : (
          <dl className="space-y-3">
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.name')}</dt>
              <dd className="text-white">{user.full_name || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.email')}</dt>
              <dd className="text-white">{user.email || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.currency')}</dt>
              <dd className="text-white">{user.currency || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.country')}</dt>
              <dd className="text-white">{user.country || '-'}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4 text-white">{t('settings.language')}</h2>
        <LanguageToggle />
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4 text-white">{language === 'es' ? 'Legal' : 'Legal'}</h2>
        <div className="flex flex-col gap-2">
          <a href="/terms" className="text-cyan-300 hover:underline">{language === 'es' ? 'Términos de uso' : 'Terms of use'}</a>
          <a href="/privacy" className="text-cyan-300 hover:underline">{language === 'es' ? 'Política de privacidad' : 'Privacy policy'}</a>
        </div>
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6">
        <button
          onClick={() => logout()}
          className="bg-red-600 text-white px-6 py-2 rounded-lg hover:bg-red-700"
        >
          {t('settings.logout')}
        </button>
      </div>
    </div>
  )
}
