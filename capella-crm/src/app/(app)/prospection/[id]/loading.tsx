export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-[1760px] px-4 py-4 lg:px-6 2xl:px-8">
      <div className="grid animate-pulse items-start gap-4 xl:grid-cols-[minmax(0,1fr)_370px] 2xl:grid-cols-[minmax(0,1fr)_390px]">
        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-navy-100 bg-white p-6">
            <div className="flex items-center gap-4">
              <div className="h-[74px] w-[74px] shrink-0 rounded-2xl bg-navy-100" />
              <div className="flex-1 space-y-3">
                <div className="h-8 w-2/3 rounded-lg bg-navy-100" />
                <div className="h-4 w-1/3 rounded bg-navy-50" />
                <div className="h-4 w-1/2 rounded bg-navy-50" />
              </div>
            </div>
          </div>
          <div className="h-24 rounded-2xl border border-navy-100 bg-white" />
          <div className="h-72 rounded-2xl border border-navy-100 bg-white" />
          <div className="h-80 rounded-2xl border border-navy-100 bg-white" />
        </div>
        <aside className="hidden space-y-3 xl:block">
          <div className="h-48 rounded-2xl border border-navy-100 bg-white" />
          <div className="h-64 rounded-2xl border border-navy-100 bg-white" />
          <div className="h-56 rounded-2xl border border-navy-100 bg-white" />
        </aside>
      </div>
    </main>
  );
}
