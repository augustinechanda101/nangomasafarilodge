// Branded loading screen: shown while auth checks or data loads
export default function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-sand font-sans">
      <div className="flex flex-col items-center gap-4">
        <img src="/nangomalogo.webp" alt="Nangoma Safari Lodge" className="h-32 w-auto translate-x-8 rounded-xl" />
        <span className="inline-block h-10 w-10 shrink-0 animate-spin rounded-full border-4 border-ochre border-t-transparent" />
      </div>
    </div>
  );
}
