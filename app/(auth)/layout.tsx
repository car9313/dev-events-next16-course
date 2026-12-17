export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex min-h-[calc(100vh-5rem)] items-center justify-center px-5 py-12">
      <div className="animate-fade-in-up motion-reduce:animate-none w-full max-w-md rounded-2xl border border-white/10 bg-dark-100/80 p-6 shadow-2xl backdrop-blur-md sm:p-8">
        {children}
      </div>
    </section>
  );
}
