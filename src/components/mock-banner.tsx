export function MockBanner() {
  return (
    <div
      role="status"
      data-testid="mock-banner"
      className="sticky top-0 z-50 bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-black"
    >
      MOCK MODE · Simulated data and sign-in. No real AI or paid API calls. / Modo simulado: datos de prueba.
    </div>
  );
}
