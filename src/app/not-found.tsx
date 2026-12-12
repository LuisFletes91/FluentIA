import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-md space-y-3 px-4 py-16">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link href="/home" className="text-accent underline">Back to home</Link>
    </main>
  );
}
