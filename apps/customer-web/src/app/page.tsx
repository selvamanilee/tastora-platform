import { AccountLink, Wordmark } from '@tastora/ui';
import { CuisineThali } from '@/components/cuisine-thali';

export default function HomePage() {
  return (
    <div className="flex min-h-svh flex-col bg-turmeric">
      <header className="px-5 pt-5 sm:px-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Wordmark />
          <AccountLink />
        </div>
      </header>
      <main className="flex flex-1 items-center overflow-hidden px-5 py-10 sm:px-10">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[5fr_6fr]">
          <div>
            <h1 className="display-type text-[clamp(2.75rem,7.5vw,5rem)]">
              Dinner, from the kitchens near you.
            </h1>
            <p className="mt-6 max-w-md text-lg">
              Tastora brings you food from restaurants around your city. Ordering isn’t open yet.
              These are the cuisines we’re starting with.
            </p>
          </div>
          <CuisineThali />
        </div>
      </main>
    </div>
  );
}
