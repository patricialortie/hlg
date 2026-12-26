import { requireAdminPage } from '@/lib/auth';
import prisma from '@/lib/prisma';
import ReviewTable from '@/components/admin/ReviewTable';
import ReviewFormToggle from '@/components/admin/ReviewFormToggle';
import { getTranslations } from 'next-intl/server';
import AdminPagination from '@/components/admin/AdminPagination';

export const dynamic = 'force-dynamic';

export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdminPage();
  const t = await getTranslations('AdminReviews');
  const resolvedParams = await searchParams;
  const page = parseInt(resolvedParams.page || '1', 10);
  const limit = 20;
  const skip = (page - 1) * limit;

  const [reviews, total, requireLoginSetting] = await Promise.all([
    prisma.review.findMany({
      skip,
      take: limit,
      select: {
        id: true,
        rating: true,
        comment: true,
        isApproved: true,
        createdAt: true,
        reviewerName: true,
        reviewerEmail: true,
        product: { select: { title: true, slug: true } },
        user: { select: { email: true } }
      },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.review.count(),
    prisma.setting.findUnique({
      where: { key: 'REQUIRE_LOGIN_FOR_REVIEWS' },
      select: { value: true }
    })
  ]);

  const requireLoginForReviews = requireLoginSetting?.value !== 'false';
  const totalPages = Math.ceil(total / limit);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
      </div>

      <ReviewFormToggle initialRequireLogin={requireLoginForReviews} />

      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <ReviewTable reviews={reviews} />
      </div>
      <AdminPagination currentPage={page} totalPages={totalPages} />
    </div>
  );
}
