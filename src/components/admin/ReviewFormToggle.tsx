'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'react-hot-toast';
import { toggleRequireLoginForReviews } from '@/actions/reviews';

export default function ReviewFormToggle({ initialRequireLogin }: { initialRequireLogin: boolean }) {
  const t = useTranslations('AdminReviews');
  const router = useRouter();
  const [requireLogin, setRequireLogin] = useState(initialRequireLogin);
  const [loading, setLoading] = useState(false);

  const handleToggle = async () => {
    const nextValue = !requireLogin;
    setLoading(true);
    try {
      const res = await toggleRequireLoginForReviews(nextValue);
      if (res?.error) {
        toast.error(res.error);
      } else {
        setRequireLogin(nextValue);
        toast.success(nextValue ? t('review_form_updated_on') : t('review_form_updated_off'));
        router.refresh();
      }
    } catch {
      toast.error('Une erreur est survenue.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-sm font-bold text-gray-900">{t('review_form_title')}</h2>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              requireLogin ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
            }`}
          >
            {requireLogin ? t('review_form_enabled') : t('review_form_disabled')}
          </span>
        </div>
        <p className="text-xs text-gray-500">{t('review_form_desc')}</p>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={requireLogin}
        aria-label={t('review_form_title')}
        disabled={loading}
        onClick={handleToggle}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed ${
          requireLogin ? 'bg-blue-600' : 'bg-gray-300'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
            requireLogin ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
