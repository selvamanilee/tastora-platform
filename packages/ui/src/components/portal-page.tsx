import { cn } from '../lib';
import { SystemStatus } from './system-status';
import { Wordmark } from './wordmark';

const TONES = {
  leaf: 'bg-leaf text-white',
  kokum: 'bg-kokum text-white',
  steel: 'bg-steel text-leaf-deep',
};

/** Front page of the partner, delivery and admin portals until sign-in arrives. */
export function PortalPage({
  product,
  tone,
  headline,
  description,
}: {
  product: string;
  tone: keyof typeof TONES;
  headline: string;
  description: string;
}) {
  return (
    <>
      <header className={cn('px-5 pt-6 pb-14 sm:px-10 sm:pb-20', TONES[tone])}>
        <div className="mx-auto max-w-6xl">
          <Wordmark product={product} />
          <h1 className="display-type mt-16 max-w-3xl text-[clamp(2.5rem,7vw,4.75rem)] sm:mt-24">
            {headline}
          </h1>
          <p className="mt-6 max-w-xl text-lg">{description}</p>
        </div>
      </header>
      <main className="px-5 py-12 sm:px-10 sm:py-16">
        <div className="mx-auto max-w-6xl">
          <SystemStatus />
        </div>
      </main>
    </>
  );
}
