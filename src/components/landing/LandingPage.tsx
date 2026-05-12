import {
  ArrowRight,
  BarChart3,
  ChefHat,
  ClipboardList,
  Clock3,
  Leaf,
  PackageCheck,
  Sparkles,
  Utensils,
} from 'lucide-react';

type LandingPageProps = {
  onSignIn: () => void;
  onSignUp: () => void;
};

const highlights = [
  {
    icon: PackageCheck,
    title: 'Inventory that stays composed',
    copy: 'Track ingredients, stock levels, expiry dates, and kitchen demand from one calm workspace.',
  },
  {
    icon: BarChart3,
    title: 'Smarter demand signals',
    copy: 'See useful forecasting cues so teams can prep confidently and reduce costly last-minute guesses.',
  },
  {
    icon: Leaf,
    title: 'Less waste, more margin',
    copy: 'Spot slow-moving items early, move stock with deals, and keep freshness decisions visible.',
  },
];

const workflow = [
  'Morning stock check',
  'Live POS movement',
  'Expiry-aware planning',
  'Waste and sales reports',
];

export function LandingPage({ onSignIn, onSignUp }: LandingPageProps) {
  return (
    <div className="min-h-screen overflow-hidden bg-[#f7f2ea] text-[#211a16]">
      <header className="fixed inset-x-0 top-0 z-30 border-b border-white/50 bg-[#f7f2ea]/80 backdrop-blur-2xl">
        <nav className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-5 sm:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="group flex items-center gap-3 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#496f4c]"
            aria-label="StockChef home"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#211a16] text-[#fff8ef] shadow-sm transition-transform duration-300 group-hover:-translate-y-0.5">
              <ChefHat className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-normal">StockChef</span>
          </button>

          <div className="hidden items-center gap-8 text-sm font-medium text-[#6d6258] md:flex">
            <a className="transition-colors hover:text-[#211a16]" href="#platform">Platform</a>
            <a className="transition-colors hover:text-[#211a16]" href="#insights">Insights</a>
            <a className="transition-colors hover:text-[#211a16]" href="#workflow">Workflow</a>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSignIn}
              className="rounded-full px-4 py-2 text-sm font-semibold text-[#3a3029] transition-colors hover:bg-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496f4c]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onSignUp}
              className="inline-flex items-center gap-2 rounded-full bg-[#211a16] px-4 py-2 text-sm font-semibold text-[#fff8ef] shadow-[0_12px_30px_rgba(33,26,22,0.16)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#3a3029] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496f4c]"
            >
              Get started
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </nav>
      </header>

      <main>
        <section className="relative min-h-screen px-5 pb-16 pt-28 sm:px-8 lg:pt-32">
          <div className="absolute inset-x-0 top-0 -z-10 h-[760px] bg-[radial-gradient(circle_at_20%_20%,rgba(244,199,134,0.36),transparent_32%),radial-gradient(circle_at_78%_8%,rgba(119,151,112,0.26),transparent_30%),linear-gradient(180deg,#fff9f0_0%,#f7f2ea_82%)]" />

          <div className="mx-auto grid w-full max-w-7xl items-center gap-12 lg:grid-cols-[0.98fr_1.02fr]">
            <div className="max-w-3xl animate-slide-up">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/60 px-3 py-2 text-sm font-semibold text-[#5d6f4f] shadow-sm backdrop-blur-xl">
                <Sparkles className="h-4 w-4" />
                Built for modern restaurant operations
              </div>

              <h1 className="max-w-4xl text-balance text-5xl font-semibold leading-[1.02] tracking-normal text-[#211a16] sm:text-6xl lg:text-7xl">
                StockChef
              </h1>
              <p className="mt-6 max-w-2xl text-xl leading-8 text-[#5f564d] sm:text-2xl sm:leading-9">
                A clean, thoughtful command center for restaurant stock, sales, expiry tracking, and waste-aware decisions.
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={onSignUp}
                  className="group inline-flex min-h-[52px] items-center justify-center gap-3 rounded-full bg-[#211a16] px-7 py-4 text-base font-semibold text-[#fff8ef] shadow-[0_18px_45px_rgba(33,26,22,0.18)] transition duration-300 hover:-translate-y-1 hover:bg-[#3a3029] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496f4c]"
                >
                  Start with StockChef
                  <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-0.5" />
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex min-h-[52px] items-center justify-center rounded-full border border-[#ded3c5] bg-white/65 px-7 py-4 text-base font-semibold text-[#2f2822] shadow-sm backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496f4c]"
                >
                  Sign in to account
                </button>
              </div>

              <div className="mt-10 grid max-w-xl grid-cols-3 gap-3 text-sm text-[#70665d]">
                <div className="rounded-3xl border border-white/70 bg-white/55 p-4 backdrop-blur-xl">
                  <p className="text-2xl font-semibold text-[#211a16]">POS</p>
                  <p className="mt-1">sales linked to stock</p>
                </div>
                <div className="rounded-3xl border border-white/70 bg-white/55 p-4 backdrop-blur-xl">
                  <p className="text-2xl font-semibold text-[#211a16]">AI</p>
                  <p className="mt-1">demand forecasts</p>
                </div>
                <div className="rounded-3xl border border-white/70 bg-white/55 p-4 backdrop-blur-xl">
                  <p className="text-2xl font-semibold text-[#211a16]">0</p>
                  <p className="mt-1">guesswork needed</p>
                </div>
              </div>
            </div>

            <div className="relative animate-fade-in">
              <div className="absolute -left-5 top-12 h-24 w-24 rounded-full bg-[#f2b464]/35 blur-3xl" />
              <div className="absolute -right-8 bottom-12 h-28 w-28 rounded-full bg-[#7b956f]/25 blur-3xl" />

              <div className="relative overflow-hidden rounded-[2rem] border border-white/70 bg-white/72 p-3 shadow-[0_30px_90px_rgba(48,38,31,0.18)] backdrop-blur-2xl">
                <div className="rounded-[1.55rem] bg-[#1f1915] p-4 text-[#fff8ef] sm:p-5">
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <div className="flex items-center gap-3">
                      <img
                        src="/android-chrome-192x192.png"
                        alt=""
                        className="h-11 w-11 rounded-2xl bg-[#fff8ef] p-1"
                      />
                      <div>
                        <p className="text-sm text-[#d6cbbd]">Tonight's kitchen</p>
                        <p className="font-semibold">Warm prep overview</p>
                      </div>
                    </div>
                    <div className="rounded-full bg-[#d9825f] px-3 py-1 text-xs font-bold text-white">
                      Live
                    </div>
                  </div>

                  <div className="grid gap-4 py-5 sm:grid-cols-[1fr_0.78fr]">
                    <div className="rounded-3xl bg-[#fff8ef] p-5 text-[#211a16]">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-[#6d6258]">Inventory health</p>
                        <ClipboardList className="h-5 w-5 text-[#5d7a54]" />
                      </div>
                      <div className="mt-6 flex items-end gap-3">
                        <span className="text-5xl font-semibold">87%</span>
                        <span className="pb-2 text-sm font-semibold text-[#5d7a54]">ready</span>
                      </div>
                      <div className="mt-6 space-y-3">
                        <div>
                          <div className="mb-2 flex justify-between text-xs font-semibold text-[#6d6258]">
                            <span>Fresh produce</span>
                            <span>92%</span>
                          </div>
                          <div className="h-2 rounded-full bg-[#eadfd2]">
                            <div className="h-2 w-[92%] rounded-full bg-[#5d7a54]" />
                          </div>
                        </div>
                        <div>
                          <div className="mb-2 flex justify-between text-xs font-semibold text-[#6d6258]">
                            <span>Bakery prep</span>
                            <span>74%</span>
                          </div>
                          <div className="h-2 rounded-full bg-[#eadfd2]">
                            <div className="h-2 w-[74%] rounded-full bg-[#d9825f]" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="rounded-3xl bg-[#30251f] p-4">
                        <div className="flex items-center gap-2 text-sm text-[#d6cbbd]">
                          <Clock3 className="h-4 w-4" />
                          next alert
                        </div>
                        <p className="mt-3 text-2xl font-semibold">3 items</p>
                        <p className="mt-1 text-sm text-[#b8a99a]">expire within 48 hours</p>
                      </div>
                      <div className="rounded-3xl bg-[#5d7a54] p-4">
                        <div className="flex items-center gap-2 text-sm text-[#eaf4df]">
                          <Utensils className="h-4 w-4" />
                          best action
                        </div>
                        <p className="mt-3 text-xl font-semibold">Bundle dinner specials</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {workflow.map((item) => (
                      <div key={item} className="rounded-2xl bg-white/[0.08] px-3 py-3 text-center text-xs font-semibold text-[#d6cbbd]">
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="platform" className="px-5 py-16 sm:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-3xl">
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#5d7a54]">Platform</p>
              <h2 className="mt-4 text-balance text-4xl font-semibold leading-tight text-[#211a16] sm:text-5xl">
                Everything a busy restaurant needs, without the clutter.
              </h2>
            </div>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {highlights.map(({ icon: Icon, title, copy }) => (
                <article
                  key={title}
                  className="rounded-[1.6rem] border border-white/70 bg-white/62 p-6 shadow-sm backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:bg-white hover:shadow-xl"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#efe4d5] text-[#4f6d49]">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-[#211a16]">{title}</h3>
                  <p className="mt-3 leading-7 text-[#675d54]">{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="insights" className="px-5 py-16 sm:px-8">
          <div className="mx-auto grid max-w-7xl gap-8 rounded-[2rem] bg-[#211a16] p-6 text-[#fff8ef] shadow-[0_30px_80px_rgba(33,26,22,0.18)] sm:p-10 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#e0a56a]">Insights</p>
              <h2 className="mt-4 text-4xl font-semibold leading-tight sm:text-5xl">
                Decisions that feel lighter during service.
              </h2>
              <p className="mt-5 text-lg leading-8 text-[#d7cabd]">
                StockChef connects daily movement with the bigger picture: where stock is going, what needs attention, and which choices protect freshness.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['Demand prediction', 'Prepare for busy windows with data-backed quantity planning.'],
                ['Waste recording', 'Capture waste moments and turn them into better ordering habits.'],
                ['Discount planning', 'Move inventory before it becomes a margin problem.'],
                ['Role-aware access', 'Give managers, cashiers, and admins the tools they need.'],
              ].map(([title, copy]) => (
                <div key={title} className="rounded-3xl bg-white/[0.08] p-5">
                  <p className="text-lg font-semibold">{title}</p>
                  <p className="mt-2 leading-7 text-[#d7cabd]">{copy}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="workflow" className="px-5 py-16 sm:px-8">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 border-t border-[#dfd3c5] pt-12 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#5d7a54]">Workflow</p>
              <h2 className="mt-4 text-balance text-4xl font-semibold leading-tight text-[#211a16] sm:text-5xl">
                From first prep to final report, StockChef keeps the kitchen aligned.
              </h2>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-3 rounded-full bg-[#211a16] px-7 py-4 font-semibold text-[#fff8ef] shadow-[0_18px_45px_rgba(33,26,22,0.16)] transition duration-300 hover:-translate-y-1 hover:bg-[#3a3029] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496f4c]"
            >
              Continue to sign in
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
