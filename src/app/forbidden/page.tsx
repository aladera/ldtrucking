import Link from "next/link";
export default function Forbidden() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-sm text-slate-500">Ask an administrator if you need this permission.</p>
        <Link href="/" className="btn-primary mt-4">Back to dashboard</Link>
      </div>
    </div>
  );
}
