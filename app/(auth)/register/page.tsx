import RegisterForm from '@/components/auth/RegisterForm';

export default function RegisterPage() {
  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <h1 className="mb-6 text-2xl font-bold">Crear cuenta</h1>
      <RegisterForm />
    </section>
  );
}
