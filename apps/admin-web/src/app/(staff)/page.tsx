import { SystemStatus } from '@tastora/ui';

export default function StatusPage() {
  return (
    <>
      <h1 className="display-type mb-10 text-4xl">Is Tastora working?</h1>
      <SystemStatus />
    </>
  );
}
