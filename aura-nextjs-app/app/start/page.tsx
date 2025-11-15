// app/start/page.tsx
export default function StartPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100">
      <div className="w-full max-w-sm text-center">
        <h1 className="text-4xl font-bold text-indigo-600 mb-4">Aura Sign In</h1>
        <p className="text-slate-600 mb-8">
          Welcome! Please log in to continue.
        </p>
        {/* Future Authentication Form will go here */}
        <div className="bg-white p-8 rounded-2xl shadow-lg">
          <p className="text-slate-500">Authentication form coming soon...</p>
        </div>
      </div>
    </div>
  );
}