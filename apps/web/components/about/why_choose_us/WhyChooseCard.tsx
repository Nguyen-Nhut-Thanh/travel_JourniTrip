import { Check, type LucideIcon } from "lucide-react";

const themes = {
  teal: {
    outer: "border-[1.5px] border-teal-400/55 bg-[#0c2938] hover:border-teal-200/90",
    inner: "border border-teal-200/35 bg-[linear-gradient(165deg,#12394b_0%,#0b1d2e_100%)]",
    orb: "border-[1.5px] border-teal-100/75 bg-[radial-gradient(circle_at_30%_30%,#459f9c,#144b58)] shadow-[0_0_16px_rgba(45,212,191,0.25)]",
    tag: "bg-[linear-gradient(90deg,#5eead4_0%,#f9a8d4_100%)]",
    accent: "text-teal-300 border-teal-300/15"
  },
  blue: {
    outer: "border-[1.5px] border-blue-400/55 bg-[#10243e] hover:border-blue-300/90",
    inner: "border border-blue-300/35 bg-[linear-gradient(165deg,#1c365c_0%,#0c1a30_100%)]",
    orb: "border-[1.5px] border-blue-200/75 bg-[radial-gradient(circle_at_30%_30%,#7298bd,#1e3a69)] shadow-[0_0_16px_rgba(96,165,250,0.25)]",
    tag: "bg-[linear-gradient(90deg,#7dd3fc_0%,#f9a8d4_100%)]",
    accent: "text-sky-300 border-sky-300/15"
  },
  gold: {
    outer: "border-[1.5px] border-amber-400/55 bg-[#242430] hover:border-yellow-300/90",
    inner: "border border-amber-200/35 bg-[linear-gradient(165deg,#3a383e_0%,#101c2e_100%)]",
    orb: "border-[1.5px] border-amber-100/75 bg-[radial-gradient(circle_at_30%_30%,#a59948,#55482a)] shadow-[0_0_16px_rgba(251,191,36,0.25)]",
    tag: "bg-[linear-gradient(90deg,#bae6fd_0%,#fde047_100%)]",
    accent: "text-amber-300 border-amber-300/15"
  },
};

type WhyChooseCardProps = {
  title: string;
  description: string;
  icon: LucideIcon;
  theme: keyof typeof themes;
  tag: string;
  benefits: readonly string[];
};

export default function WhyChooseCard({ title, description, icon: Icon, theme, tag, benefits }: WhyChooseCardProps) {
  const colors = themes[theme];
  return (
    <article className={`relative rounded-[22px] p-1.5 shadow-[0_12px_24px_rgba(0,0,0,0.18)] transition-colors duration-200 ${colors.outer}`}>
      <div className={`relative flex h-full flex-col rounded-[17px] px-6 pb-5 pt-8 ${colors.inner}`}>
        <div className={`absolute -top-9 left-1/2 flex size-16 -translate-x-1/2 items-center justify-center rounded-full ${colors.orb}`}>
          <Icon aria-hidden="true" className={`size-8 ${colors.accent}`} />
        </div>
        <div className="mb-3 flex justify-end">
          <span className={`rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-900 shadow-sm ${colors.tag}`}>{tag}</span>
        </div>
        <div className="mb-4 text-center">
          <h3 className="mb-2.5 text-xl font-bold tracking-tight text-white">{title}</h3>
          <p className="text-[13.5px] leading-relaxed text-slate-200/85">{description}</p>
        </div>
        <ul className={`mt-auto space-y-2 border-t pt-3 text-[13.5px] ${colors.accent}`}>
          {benefits.map((benefit) => (
            <li key={benefit} className="flex items-start gap-2.5">
              <Check aria-hidden="true" strokeWidth={2.5} className="mt-0.5 size-4 shrink-0" />
              <span className="text-slate-100/95">{benefit}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
