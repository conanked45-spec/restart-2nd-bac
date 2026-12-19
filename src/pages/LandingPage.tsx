import React from "react";
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  Landmark,
  Languages,
  ListChecks,
  Moon,
  Rocket,
  ShieldCheck,
  Sun,
  Target,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { PWAInstallButton } from "../components/PWAInstallButton.tsx";
import { useTheme } from "../context/ThemeContext.tsx";
import type { AppSection } from "../components/SiteNav.tsx";

interface LandingPageProps {
  onNavigate: (section: AppSection) => void;
}

const HIGHLIGHTS = [
  { Icon: CalendarDays, label: "٣٠ يوم منظم", sub: "خطة كاملة يوم بيوم" },
  { Icon: FileCheck2, label: "امتحانات قصيرة", sub: "تقييم فوري بعد كل يوم" },
  { Icon: BookMarked, label: "٣ مواد أساسية", sub: "عربي · إنجليزي · تاريخ" },
  { Icon: ShieldCheck, label: "متابعة ولي الأمر", sub: "تقارير تقدم مباشرة" },
];

const FEATURES = [
  {
    Icon: CalendarDays,
    title: "خطة يوم بيوم",
    desc: "منهجك متقسم لأيام ومهام واضحة، مع مساحة تتابع فيها اللي خلصته بانتظام.",
  },
  {
    Icon: FileCheck2,
    title: "أسئلة وامتحانات",
    desc: "أسئلة اختيار من متعدد وامتحانات قصيرة تساعدك تراجع دروس اليوم وتثبّت الفهم.",
  },
  {
    Icon: Target,
    title: "راجع أخطاءك",
    desc: "سجل تلقائي للأسئلة اللي غلطت فيها عشان ترجع لها وتقوّي نقاط ضعفك.",
  },
  {
    Icon: ClipboardCheck,
    title: "مهام «ذاكرت وحليت»",
    desc: "تابع كل درس بخطوتين واضحتين (ذاكرت + حليت) ونسبة إنجازك اليومية.",
  },
  {
    Icon: TrendingUp,
    title: "تابع تقدمك",
    desc: "بيانات الطالب وتقاريره تساعده يلاحظ تقدمه ويحافظ على استمراره.",
  },
  {
    Icon: Users,
    title: "متابعة ولي الأمر",
    desc: "لوحة مستقلة لمتابعة تقارير الطالب والاشتراكات وطلبات تعديل البيانات.",
  },
];

const SUBJECTS = [
  { Icon: BookOpen, name: "اللغة العربية", desc: "نصوص · نحو · بلاغة · قصة · إملاء", color: "var(--ar)" },
  { Icon: Languages, name: "اللغة الإنجليزية", desc: "Units 1–5 · Grammar · Writing · Story", color: "var(--en)" },
  { Icon: Landmark, name: "التاريخ", desc: "الوحدات التلاتة كاملة + مراجعات نهائية", color: "var(--hi)" },
];

const STEPS = [
  {
    Icon: UserPlus,
    title: "١. سجّل بياناتك مرة واحدة",
    desc: "اكتب اسمك ورقمك وبيانات ولي الأمر لربط حسابك بالمتابعة والمزامنة.",
  },
  {
    Icon: ListChecks,
    title: "٢. التزم بجدولك اليومي",
    desc: "افتح مهام اليوم وعلّم على «ذاكرت» و«حليت» وكمّل أذكارك اليومية.",
  },
  {
    Icon: Trophy,
    title: "٣. امتحن وتابع مستواك",
    desc: "حل امتحان اليوم القصير وراجع أخطاءك وشوف تقدمك لحظة بلحظة.",
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const { light, toggleTheme } = useTheme();

  return (
    <main className="w-[min(1200px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-4 sm:pt-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 mb-5 sm:mb-8 md:mb-10 w-full min-w-0">
        <a
          href="/home.html"
          onClick={(e) => {
            e.preventDefault();
            onNavigate("home");
          }}
          className="flex items-center gap-2.5 sm:gap-3 no-underline text-[var(--tx)] min-w-0 max-w-full"
          aria-label="Restart Baccalureate - الرئيسية"
        >
          <span
            className="w-11 h-11 sm:w-[58px] sm:h-[58px] md:w-[72px] md:h-[72px] border border-[var(--edge)] rounded-[14px] sm:rounded-[20px] bg-[var(--panel)] grid place-items-center overflow-hidden shrink-0 shadow-[var(--shadow)]"
            aria-hidden="true"
          >
            <img src="/assets/restart-logo.jpeg" alt="" className="w-full h-full object-cover" />
          </span>
          <span className="min-w-0">
            <strong className="block text-[15px] sm:text-[17px] md:text-[19px] leading-snug truncate">
              Restart Baccalureate
            </strong>
            <small className="block text-[var(--mut)] text-[11.5px] sm:text-[12px] truncate">
              خطوتك المنظمة نحو هدفك
            </small>
          </span>
        </a>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="تغيير المظهر"
            className="rb-btn rb-btn-gh px-2.5 sm:px-3 min-h-[40px] sm:min-h-[44px]"
          >
            {light ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
          </button>
          <a
            href="/parent.html"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("parent");
            }}
            className="rb-btn rb-btn-gh hidden sm:inline-flex"
          >
            <Users className="w-[18px] h-[18px]" />
            <span>لوحة ولي الأمر</span>
          </a>
          <a
            href="/student.html"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("student");
            }}
            className="rb-btn rb-btn-pri px-3 sm:px-4 min-h-[40px] sm:min-h-[44px] text-[13.5px] sm:text-[15.5px]"
          >
            <GraduationCap className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0" />
            <span>واجهة الطلاب</span>
            <ArrowLeft className="w-[15px] h-[15px] sm:w-[16px] sm:h-[16px] shrink-0 hidden sm:inline" />
          </a>
        </div>
      </header>

      <section
        className="relative overflow-hidden p-5 sm:p-9 md:p-12 lg:p-14 border border-[var(--edge)] rounded-[20px] sm:rounded-[24px] md:rounded-[28px] text-center shadow-[var(--shadow)]"
        style={{
          background: light
            ? "linear-gradient(135deg,#fff,#e3f0f7)"
            : "linear-gradient(135deg,#102844 0%,#0c2139 70%,#102844 100%)",
        }}
      >
        <span className="inline-flex items-center gap-2 px-3.5 py-1.5 border border-[#f2b63266] rounded-full text-[var(--gold)] bg-[#f2b63214] text-[13px] font-bold">
          <BookOpen className="w-4 h-4" />
          <span>منصة واحدة.. ومذاكرة أوضح</span>
        </span>
        <h1 className="max-w-[780px] mx-auto mt-5 mb-3 text-[clamp(28px,5.2vw,50px)] leading-[1.28] font-bold [text-wrap:balance]">
          ابدأ يومك بخطة، وقرّب <span className="text-[var(--gold)]">خطوة من هدفك</span>
        </h1>
        <p className="max-w-[660px] mx-auto text-[var(--mut)] text-[clamp(15px,2.2vw,18px)]">
          Restart Baccalureate بتجمع لك تنظيم المذاكرة، مهام يومية، والامتحانات القصيرة في مكان واحد، عشان تتابع تقدمك يومًا بعد يوم.
        </p>
        <div className="flex flex-col sm:flex-row justify-center items-stretch sm:items-center sm:flex-wrap gap-2.5 mt-6 sm:mt-7">
          <button type="button" onClick={() => onNavigate("student")} className="rb-btn rb-btn-pri w-full sm:w-auto">
            <Rocket className="w-[18px] h-[18px]" />
            <span>ابدأ رحلتك الدراسية</span>
            <ArrowLeft className="w-[16px] h-[16px]" />
          </button>
          <div className="flex flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
            <button type="button" onClick={() => onNavigate("parent")} className="rb-btn rb-btn-gh flex-1 sm:flex-none">
              <Users className="w-[18px] h-[18px]" />
              <span>أنا ولي أمر</span>
            </button>
            <PWAInstallButton variant="ghost" />
          </div>
        </div>
      </section>

      {/* Highlights strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mt-4 sm:mt-5" aria-label="مميزات سريعة">
        {HIGHLIGHTS.map(({ Icon, label, sub }) => (
          <div
            key={label}
            className="flex flex-col sm:flex-row items-center text-center sm:text-start gap-2 sm:gap-3 p-3 sm:p-4 rounded-[16px] sm:rounded-[18px] bg-[var(--panel)] border border-[var(--line)] shadow-[var(--shadow)] min-w-0"
          >
            <div
              className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-[12px] sm:rounded-[13px] bg-[var(--panel2)] border border-[var(--edge)] grid place-items-center text-[var(--gold)]"
              aria-hidden="true"
            >
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <strong className="block text-[14px] sm:text-[15px] leading-snug">{label}</strong>
              <small className="block text-[11.5px] sm:text-[12px] text-[var(--mut)] mt-0.5 leading-snug">{sub}</small>
            </div>
          </div>
        ))}
      </section>

      {/* Features */}
      <section className="pt-11 pb-3" aria-labelledby="features-title">
        <div className="text-center mx-auto mb-6 max-w-[680px]">
          <h2 id="features-title" className="text-[clamp(22px,3.8vw,30px)] font-bold mb-1">
            كل اللي تحتاجه للمذاكرة، مرتب قدامك
          </h2>
          <p className="text-[var(--mut)] m-0">أدوات بسيطة تساعدك تبدأ، تلتزم، وتعرف وصلت لفين.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-3.5">
          {FEATURES.map(({ Icon, title, desc }) => (
            <article
              key={title}
              className="sm:min-h-[168px] p-4 sm:p-5 border border-[var(--line)] rounded-[18px] sm:rounded-[20px] bg-[var(--panel)] shadow-[var(--shadow)]"
            >
              <div
                className="w-10 h-10 sm:w-11 sm:h-11 mb-2.5 sm:mb-3 grid place-items-center border border-[var(--edge)] rounded-[13px] sm:rounded-[14px] bg-[var(--panel2)] text-[var(--gold)]"
                aria-hidden="true"
              >
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="text-[17px] sm:text-[18px] font-bold mb-1">{title}</h3>
              <p className="text-[var(--mut)] text-[13.5px] sm:text-[14px] leading-relaxed m-0">{desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Core Subjects */}
      <section
        className="mt-7 sm:mt-8 p-4 sm:p-6 border border-[var(--edge)] rounded-[20px] sm:rounded-[22px] bg-[var(--panel)] space-y-4 sm:space-y-5 shadow-[var(--shadow)]"
        aria-labelledby="study-title"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h2 id="study-title" className="text-[19px] sm:text-[22px] font-bold mb-1 flex items-center gap-2">
              <BookMarked className="w-5 h-5 text-[var(--gold)] shrink-0" />
              <span>ابدأ بخطة منظمة للمواد الأساسية</span>
            </h2>
            <p className="text-[var(--mut)] text-[13.5px] sm:text-[15px] m-0">
              سجّل بياناتك مرة واحدة، وبعدها ادخل على واجهتك لمتابعة المهام والامتحانات.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("student")}
            className="rb-btn rb-btn-pri w-full sm:w-auto"
          >
            <GraduationCap className="w-[18px] h-[18px]" />
            <span>الدخول لواجهة الطلاب</span>
            <ArrowLeft className="w-[16px] h-[16px]" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3" aria-label="مواد المنصة">
          {SUBJECTS.map(({ Icon, name, desc, color }) => (
            <div
              key={name}
              className="flex items-start gap-3 p-4 rounded-[16px] bg-[var(--panel2)] border border-[var(--line)]"
            >
              <span
                className="w-10 h-10 shrink-0 rounded-[12px] grid place-items-center text-white"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              >
                <Icon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <strong className="block text-[16px] leading-snug">{name}</strong>
                <small className="block text-[12.5px] text-[var(--mut)] mt-0.5">{desc}</small>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="pt-10 pb-2" aria-labelledby="steps-title">
        <div className="text-center mx-auto mb-5 max-w-[640px]">
          <h2 id="steps-title" className="text-[clamp(21px,3.4vw,28px)] font-bold mb-1">
            كيف تبدأ في ٣ خطوات؟
          </h2>
          <p className="text-[var(--mut)] m-0">خطوات واضحة توصّلك للالتزام من أول يوم.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {STEPS.map(({ Icon, title, desc }) => (
            <div
              key={title}
              className="p-5 rounded-[20px] bg-[var(--panel)] border border-[var(--line)] shadow-[var(--shadow)] flex flex-col gap-2"
            >
              <div
                className="w-11 h-11 rounded-[13px] bg-[#f2b6321f] border border-[#f2b63255] grid place-items-center text-[var(--gold)]"
                aria-hidden="true"
              >
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="text-[17px] font-bold m-0">{title}</h3>
              <p className="text-[var(--mut)] text-[14px] m-0">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="text-center pt-10 px-3 pb-2">
        <div className="inline-flex items-center gap-1.5 text-[var(--ok)] text-[13.5px] font-bold mb-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>متابعة مستمرة وتنظيم واضح</span>
        </div>
        <h2 className="text-[clamp(22px,4vw,30px)] font-bold mb-2">كل بداية منظمة بتفرق</h2>
        <p className="mx-auto mb-5 text-[var(--mut)] max-w-[590px]">
          ابدأ بخطوة صغيرة النهارده، وخلي خطتك تساعدك تكمّل بثبات.
        </p>
        <div className="flex justify-center flex-wrap gap-2.5">
          <button type="button" onClick={() => onNavigate("student")} className="rb-btn rb-btn-pri">
            <Rocket className="w-[18px] h-[18px]" />
            <span>يلا نبدأ المذاكرة</span>
          </button>
          <button type="button" onClick={() => onNavigate("parent")} className="rb-btn rb-btn-gh">
            <Users className="w-[18px] h-[18px]" />
            <span>دخول ولي الأمر</span>
          </button>
        </div>
      </section>
    </main>
  );
};
