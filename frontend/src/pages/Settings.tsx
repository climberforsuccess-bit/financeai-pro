import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import LanguageToggle from '../components/LanguageToggle'

export default function Settings() {
  const { user, logout } = useAuthStore()
  const { t } = useLanguage()

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-4xl font-bold text-gray-900 mb-8">
        {t('settings.title')}
      </h1>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4">{t('settings.profile')}</h2>
        {!user ? (
          <p className="text-gray-500">{t('settings.noProfile')}</p>
        ) : (
          <dl className="space-y-3">
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-gray-700">{t('settings.name')}</dt>
              <dd className="text-gray-900">{user.full_name || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-gray-700">{t('settings.email')}</dt>
              <dd className="text-gray-900">{user.email || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-gray-700">{t('settings.currency')}</dt>
              <dd className="text-gray-900">{user.currency || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-gray-700">{t('settings.country')}</dt>
              <dd className="text-gray-900">{user.country || '-'}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4">{t('settings.language')}</h2>
        <LanguageToggle />
      </div>

      <div className="bg-white rounded-lg shadow p-6">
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
