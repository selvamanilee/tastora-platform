'use client';

import {
  useAction,
  useApi,
  useAuth,
  useInvalidate,
  useOwnReview,
  useReviews,
} from '@tastora/api-client/react';
import { reviewSchema } from '@tastora/schemas';
import type { PublicRestaurant, Review } from '@tastora/types';
import { Button, ButtonLink, cn, ProblemNotice, TextArea, useForm } from '@tastora/ui';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { GrowingList } from './growing-list';
import { Star } from './icons';
import { RatingText } from './restaurant-facts';

const RATINGS = [
  { value: 1, label: 'Bad' },
  { value: 2, label: 'Poor' },
  { value: 3, label: 'Fine' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Excellent' },
];

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

export function Reviews({ restaurant }: { restaurant: PublicRestaurant }) {
  const query = useReviews(restaurant.id);
  return (
    <section
      id="reviews"
      aria-labelledby="reviews-title"
      className="mt-14 scroll-mt-4 border-t border-border pt-7"
    >
      <h2 id="reviews-title" className="text-2xl font-bold">
        Reviews
      </h2>
      <div className="mt-4 grid gap-10 md:grid-cols-[1fr_minmax(0,24rem)] md:gap-12">
        <div className="md:order-last">
          <OwnReviewArea restaurantId={restaurant.id} />
        </div>
        <div>
          <GrowingList
            query={query}
            loadingLabel="Loading reviews"
            empty={<p>Nobody has reviewed this restaurant yet.</p>}
          >
            {(reviews) => (
              <>
                <p className="text-lg">
                  <RatingText rating={restaurant.rating} />
                </p>
                <ul className="mt-2 divide-y divide-border">
                  {reviews.map((review) => (
                    <ReviewEntry key={review.id} review={review} />
                  ))}
                </ul>
              </>
            )}
          </GrowingList>
        </div>
      </div>
    </section>
  );
}

function ReviewEntry({ review: { rating, comment, authorName, updatedAt } }: { review: Review }) {
  return (
    <li className="py-5">
      <p className="flex flex-wrap items-center gap-x-3">
        <Stars rating={rating} />
        <span className="font-semibold">{authorName ?? 'A customer'}</span>
        <time dateTime={updatedAt} className="text-muted-foreground">
          {dateFormat.format(new Date(updatedAt))}
        </time>
      </p>
      {comment && <p className="mt-1.5 max-w-prose break-words whitespace-pre-line">{comment}</p>}
    </li>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5`} className="inline-flex text-leaf">
      {RATINGS.map(({ value }) => (
        <Star key={value} filled={value <= rating} />
      ))}
    </span>
  );
}

/** Your review, or what you need to do before writing one. */
function OwnReviewArea({ restaurantId }: { restaurantId: string }) {
  const auth = useAuth();
  const pathname = usePathname();
  const { data, error, refetch, isFetching } = useOwnReview(restaurantId);
  const [editing, setEditing] = useState(false);

  if (auth.status === 'signed-out') {
    return (
      <>
        <p>Eaten here? Tell others what it was like.</p>
        <ButtonLink
          href={`/sign-in?next=${encodeURIComponent(pathname)}`}
          variant="outline"
          className="mt-3"
        >
          Sign in to write a review
        </ButtonLink>
      </>
    );
  }
  if (auth.status !== 'signed-in') return null;
  if (error && !data) {
    return (
      <ProblemNotice message={error.message}>
        <Button onClick={() => refetch()} disabled={isFetching}>
          Load your review
        </Button>
      </ProblemNotice>
    );
  }
  if (!data) return null;
  if (data.review && !editing) {
    return (
      <SavedReview
        restaurantId={restaurantId}
        review={data.review}
        hiddenReason={data.hiddenReason}
        onEdit={() => setEditing(true)}
      />
    );
  }
  if (!data.canReview) {
    return <p>You can write a review once an order from here has been delivered to you.</p>;
  }
  return (
    <ReviewForm restaurantId={restaurantId} review={data.review} onDone={() => setEditing(false)} />
  );
}

function SavedReview({
  restaurantId,
  review,
  hiddenReason,
  onEdit,
}: {
  restaurantId: string;
  review: Review;
  hiddenReason: string | null;
  onEdit: () => void;
}) {
  const { client } = useApi();
  const refresh = useRefreshRatings();
  const { run, pending, error } = useAction();
  return (
    <div>
      <h3 className="text-lg font-bold">Your review</h3>
      <p className="mt-2">
        <Stars rating={review.rating} />
      </p>
      {review.comment && <p className="mt-1 break-words whitespace-pre-line">{review.comment}</p>}
      {hiddenReason && (
        <p className="mt-3 border-l-4 border-destructive pl-4 break-words">
          Only you can see this review, because Tastora hid it: {hiddenReason}
        </p>
      )}
      <div className="flex gap-6">
        <Button variant="link" onClick={onEdit}>
          Change review
        </Button>
        <Button
          variant="link"
          disabled={pending}
          onClick={() =>
            run(async () => {
              await client.removeReview(restaurantId);
              await refresh();
            })
          }
        >
          {pending ? 'Removing' : 'Remove review'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function ReviewForm({
  restaurantId,
  review,
  onDone,
}: {
  restaurantId: string;
  review: Review | null;
  onDone: () => void;
}) {
  const { client } = useApi();
  const refresh = useRefreshRatings();
  const form = useForm({
    schema: reviewSchema,
    initial: { rating: review?.rating, comment: review?.comment ?? '' },
    onSubmit: async (input) => {
      await client.saveReview(restaurantId, input);
      await refresh();
      onDone();
    },
  });
  const { rating } = form.values;
  const ratingError = form.errorFor('rating');

  return (
    <form {...form.formProps} className="space-y-4">
      <h3 className="text-lg font-bold">{review ? 'Change your review' : 'Write a review'}</h3>
      {form.formError && <ProblemNotice message={form.formError} />}
      <fieldset aria-describedby={ratingError ? 'rating-error' : undefined}>
        <legend className="font-semibold">How was the food?</legend>
        <div className="mt-1 flex items-center">
          {RATINGS.map(({ value, label }) => (
            <label
              key={value}
              className="relative grid size-11 cursor-pointer place-items-center rounded-sm has-focus-visible:outline-3 has-focus-visible:-outline-offset-3"
            >
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === value}
                onChange={() => form.setValue('rating', value)}
                className="sr-only"
              />
              <span className="sr-only">
                {value}, {label}
              </span>
              <Star
                filled={value <= (rating ?? 0)}
                className={cn('size-8', value <= (rating ?? 0) && 'text-leaf')}
              />
            </label>
          ))}
          <span aria-hidden className="ml-2 font-semibold">
            {RATINGS.find(({ value }) => value === rating)?.label}
          </span>
        </div>
        {ratingError && (
          <p id="rating-error" className="font-medium text-destructive">
            {ratingError}
          </p>
        )}
      </fieldset>
      <TextArea
        label="What should others know? (optional)"
        hint="Shown with your first name."
        maxLength={1000}
        {...form.field('comment')}
      />
      <div className="flex gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save review'}
        </Button>
        {review && (
          <Button variant="link" onClick={onDone}>
            Keep the old one
          </Button>
        )}
      </div>
    </form>
  );
}

/** A review also changes the averages shown elsewhere. */
function useRefreshRatings() {
  const invalidate = useInvalidate();
  return () => invalidate('reviews', 'public-restaurant', 'restaurants');
}
