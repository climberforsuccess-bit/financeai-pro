import { useLanguage } from '../context/LanguageContext'

export default function LanguageToggle() {
  const { language, setLanguage } = useLanguage()

  return (
    <div className="flex items-center gap-1 bg-[#132c4f] border border-white/20 rounded-full p-1">
      <button
        onClick={() => setLanguage('es')}
        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all ${
          language === 'es'
            ? 'bg-blue-600 text-white shadow-md'
            : 'text-slate-300 hover:bg-[#12294d]'
        }`}
      >
        🇪🇸 ES
      </button>
      <button
        onClick={() => setLanguage('en')}
        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all ${
          language === 'en'
            ? 'bg-blue-600 text-white shadow-md'
            : 'text-slate-300 hover:bg-[#12294d]'
        }`}
      >
        🇺🇸 EN
      </button>
    </div>
  )
}
