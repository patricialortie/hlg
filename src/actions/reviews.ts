'use server';

import prisma from '@/lib/prisma';
import { revalidatePath, updateTag } from 'next/cache';
import { requireAuth, requireAdmin } from '@/lib/auth';
import { getCachedSettings } from '@/lib/cache';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// --- Client Actions ---

export async function submitReview(
  productId: string,
  rating: number,
  comment: string,
  guestInfo?: { reviewerName?: string; reviewerEmail?: string }
) {
  const settings = await getCachedSettings();
  const requireLogin = settings.REQUIRE_LOGIN_FOR_REVIEWS !== 'false';

  let user: Awaited<ReturnType<typeof requireAuth>> | null = null;
  try {
    user = await requireAuth();
  } catch {
    user = null;
  }

  if (requireLogin && !user) {
    return { error: "Sie müssen angemeldet sein, um eine Bewertung abzugeben." };
  }

  if (!productId || !UUID_REGEX.test(productId)) {
    return { error: "Ungültige Produkt-ID." };
  }

  const intRating = Number(rating);
  if (!Number.isInteger(intRating) || intRating < 1 || intRating > 5) {
    return { error: "Die Bewertung muss eine ganze Zahl zwischen 1 und 5 sein." };
  }

  const cleanComment = String(comment || '').trim();
  if (cleanComment.length < 3 || cleanComment.length > 2000) {
    return { error: "Ihre Bewertung muss zwischen 3 und 2000 Zeichen lang sein." };
  }

  const rawName = String(guestInfo?.reviewerName || '').trim();
  const rawEmail = String(guestInfo?.reviewerEmail || '').trim().toLowerCase();

  let reviewerName = '';
  let reviewerEmail: string | null = null;

  if (!user) {
    if (rawName.length < 2 || rawName.length > 80) {
      return { error: "Bitte geben Sie Ihren Namen ein (2–80 Zeichen)." };
    }
    if (!rawEmail || rawEmail.length > 160 || !EMAIL_REGEX.test(rawEmail)) {
      return { error: "Bitte geben Sie eine gültige E-Mail-Adresse ein." };
    }

    const ip = await getClientIp();
    const rl = await checkRateLimit(`guest_review_${ip}`, 3, 3600);
    if (!rl.success) {
      return { error: "Zu viele Bewertungen in kurzer Zeit. Bitte versuchen Sie es später erneut." };
    }

    reviewerName = rawName;
    reviewerEmail = rawEmail;
  } else {
    reviewerName =
      rawName.length >= 2 && rawName.length <= 80
        ? rawName
        : user.email
          ? user.email.split('@')[0]
          : 'Client';
    reviewerEmail = user.email || null;
  }

  // Check product existence
  const product = await prisma.product.findUnique({
    where: { id: productId, isDeleted: false },
    select: { id: true, slug: true },
  });
  if (!product) {
    return { error: "Produkt nicht gefunden." };
  }

  // Prevent spamming multiple reviews on the same product within 1 hour
  const recentReview = await prisma.review.findFirst({
    where: {
      productId,
      createdAt: { gte: new Date(Date.now() - 3600_000) },
      ...(user ? { userId: user.id } : { reviewerEmail }),
    },
    select: { id: true },
  });
  if (recentReview) {
    return { error: "Sie haben kürzlich bereits eine Bewertung für dieses Produkt abgegeben." };
  }

  try {
    await prisma.review.create({
      data: {
        productId,
        userId: user ? user.id : null,
        reviewerName,
        reviewerEmail,
        rating: intRating,
        comment: cleanComment,
        isApproved: false // Requires admin moderation by default
      }
    });

    revalidatePath(`/produkt/[slug]`, 'page');
    revalidatePath(`/product/[slug]`, 'page');
    revalidatePath(`/account/reviews`);

    return { success: true };
  } catch (error) {
    console.error("Erreur lors de l'ajout de l'avis:", error);
    return { error: "Beim Speichern Ihrer Bewertung ist ein Fehler aufgetreten." };
  }
}

// --- Admin Actions ---

export async function toggleRequireLoginForReviews(requireLogin: boolean) {
  await requireAdmin();
  const nextValue = Boolean(requireLogin);

  try {
    await prisma.setting.upsert({
      where: { key: 'REQUIRE_LOGIN_FOR_REVIEWS' },
      update: { value: nextValue ? 'true' : 'false' },
      create: { key: 'REQUIRE_LOGIN_FOR_REVIEWS', value: nextValue ? 'true' : 'false' },
    });

    updateTag('settings');
    revalidatePath('/', 'layout');
    revalidatePath('/produkt/[slug]', 'page');
    revalidatePath('/admin/reviews');
    revalidatePath('/admin/settings/store-features');

    return { success: true, requireLogin: nextValue };
  } catch (error) {
    console.error("Error toggling require login for reviews setting:", error);
    return { error: "Fehler beim Speichern der Einstellung." };
  }
}

export async function toggleReviewApproval(reviewId: string, isApproved: boolean) {
  await requireAdmin();
  if (!reviewId || !UUID_REGEX.test(reviewId)) return;

  await prisma.review.update({
    where: { id: reviewId },
    data: { isApproved: Boolean(isApproved) }
  });

  updateTag('products');
  revalidatePath('/admin/reviews');
  revalidatePath(`/produkt/[slug]`, 'page');
  revalidatePath(`/product/[slug]`, 'page');
}

export async function updateReview(reviewId: string, rating: number, comment: string, createdAtStr: string) {
  await requireAdmin();
  if (!reviewId || !UUID_REGEX.test(reviewId)) return;

  const intRating = Math.min(Math.max(1, Math.round(Number(rating) || 5)), 5);

  await prisma.review.update({
    where: { id: reviewId },
    data: {
      rating: intRating,
      comment: String(comment || '').trim().slice(0, 5000),
      createdAt: new Date(createdAtStr)
    }
  });

  updateTag('products');
  revalidatePath('/admin/reviews');
  revalidatePath(`/produkt/[slug]`, 'page');
  revalidatePath(`/product/[slug]`, 'page');
}

export async function deleteReview(reviewId: string) {
  await requireAdmin();
  if (!reviewId || !UUID_REGEX.test(reviewId)) return;

  await prisma.review.delete({
    where: { id: reviewId }
  });

  updateTag('products');
  revalidatePath('/admin/reviews');
  revalidatePath(`/produkt/[slug]`, 'page');
  revalidatePath(`/product/[slug]`, 'page');
}
