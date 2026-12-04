"use client";

import NavItemLabel from "@/components/common/navigation_layout/NavItemLabel";
import { getToken } from "@/lib/auth/client/session";
import { navData } from "@/lib/navigation/items";
import { useNavLocationData } from "@/lib/navigation/useNavLocationData";
import { ChevronDown, Globe, Loader2, MapPin, Menu, User, X, } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Hiển thị thanh điều hướng chung, menu điểm đến và tài khoản trên máy tính, điện thoại. */
export default function Header() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [expandedItems, setExpandedItems] = useState<string[]>([]);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const safePathname = pathname ?? "";
  const isAdmin = safePathname.startsWith("/admin");
  const { navLocationData, isLoadingNav } = useNavLocationData(!isAdmin);
  const isHome = safePathname === "/";
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (!isHome) {
      setIsScrolled(false);
      return;
    }

    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isHome]);

  const isLight = !isHome || isScrolled;

  useEffect(() => {
    if (!isMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    mobileMenuRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Đóng menu"]')?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMenuOpen(false);
      if (event.key !== "Tab") return;
      const targets = Array.from(mobileMenuRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])
        .filter(element => !element.closest('[inert]'));
      const first = targets[0];
      const last = targets.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    const desktop = window.matchMedia("(min-width: 1280px) and (hover: hover) and (pointer: fine)");
    const closeOnDesktop = () => { if (desktop.matches) setIsMenuOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      desktop.removeEventListener("change", closeOnDesktop);
      menuButtonRef.current?.focus();
    };
  }, [isMenuOpen]);

  useEffect(() => {
    const checkAuth = () => {
      const token = getToken();
      setIsLoggedIn(!!token);
    };
    checkAuth();
    setIsMenuOpen(false);
    setExpandedItems([]);
    window.addEventListener("auth-change", checkAuth);
    return () => window.removeEventListener("auth-change", checkAuth);
  }, [pathname]);

  if (isAdmin) return null;

  const toggleExpand = (title: string) => {
    setExpandedItems((prev) =>
      prev.includes(title) ? prev.filter((i) => i !== title) : [...prev, title],
    );
  };

  return (
    <>
      {/* Desktop Header Overlay */}
      <header
        suppressHydrationWarning
        className={`z-40 flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-300 sm:px-6 xl:px-[42px] xl:py-3.5 ${
          !isHome
            ? "sticky top-0 border-b border-gray-100 bg-white"
            : isScrolled
              ? "fixed left-0 top-0 border-b border-gray-100 bg-white shadow-sm animate-slide-down"
              : "fixed left-0 top-0 bg-transparent"
        }`}
      >
        <Link
          href="/"
          className={`text-[24px] font-black italic tracking-[-0.5px] no-underline transition-colors ${isLight ? "text-blue-600" : "text-white"}`}
        >
          JourniTrip<span className="text-[#f2c94c]">.</span>
        </Link>

        <div className="flex shrink-0 items-center gap-6 xl:gap-[42px]">
          <nav className="desktop-navigation hidden h-full items-center gap-6 xl:flex">
            {navData.map((item) => (
              <div key={item.title} className="group relative flex items-center">
                {item.isMega ? (
                  <button className={`flex items-center gap-1.5 text-[14px] font-bold uppercase tracking-[1px] no-underline transition-colors py-2 outline-none ${isLight ? "text-gray-700 hover:text-blue-600" : "text-white/85 hover:text-white"}`}>
                    <NavItemLabel item={item} />
                    <ChevronDown
                      size={14}
                      className="group-hover:rotate-180 transition-transform"
                    />
                  </button>
                ) : (
                  <Link
                    href={item.href}
                    className={`relative text-[14px] font-bold uppercase tracking-[1px] no-underline transition-colors py-2 ${
                      (safePathname === item.href || (item.href !== "/" && safePathname.startsWith(`${item.href}/`)))
                        ? `${isLight ? "text-blue-600" : "text-white"} after:absolute after:bottom-[-2px] after:left-0 after:h-[2px] after:w-full after:rounded-full after:bg-[#f2c94c] after:content-['']`
                        : isLight ? "text-gray-700 hover:text-blue-600" : "text-white/85 hover:text-white"
                    }`}
                  >
                    <NavItemLabel item={item} />
                  </Link>
                )}

                {/* Mega Menu Desktop */}
                {item.isMega && (
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-4 w-[1000px] bg-white shadow-2xl rounded-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform group-hover:translate-y-0 translate-y-2 z-50 overflow-hidden">
                    {isLoadingNav ? (
                      <div className="flex items-center justify-center p-12 text-gray-400 gap-2">
                        <Loader2 className="animate-spin" size={18} />
                        <span className="text-xs font-medium">Đang tải địa điểm...</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-12 min-h-[400px]">
                        <div className="col-span-9 p-8 border-r border-gray-100 bg-gray-50/50">
                          <div className="flex items-center gap-2 mb-6 text-blue-600">
                            <MapPin size={20} />
                            <span className="font-bold uppercase tracking-wider text-sm">
                              Trong nước
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-8">
                            {navLocationData?.domestic.map((region) => (
                              <div key={region.region}>
                                <h4 className="font-bold text-gray-900 mb-4 pb-2 border-b border-gray-200 text-[11px] uppercase tracking-widest">
                                  {region.region}
                                </h4>
                                <ul className="space-y-2 max-h-[250px] overflow-y-auto pr-2 no-scrollbar">
                                  {region.cities.map((city) => (
                                    <li key={city.slug}>
                                      <Link
                                        href={`/tours?location=${city.slug}`}
                                        className="text-[12px] text-gray-500 hover:text-blue-600 transition-colors block font-medium"
                                      >
                                        {city.name}
                                      </Link>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="col-span-3 p-8 bg-white">
                          <div className="flex items-center gap-2 mb-6 text-amber-500">
                            <Globe size={20} />
                            <span className="font-bold uppercase tracking-wider text-sm">
                              Quốc tế
                            </span>
                          </div>
                          <div className="max-h-[300px] overflow-y-auto pr-2 no-scrollbar space-y-2">
                            {navLocationData?.international.map((country) => (
                              <Link
                                key={country.slug}
                                href={`/tours?country=${country.slug}`}
                                className="text-[12px] text-gray-500 hover:text-blue-600 block py-1 transition-colors font-bold"
                              >
                                {country.name}
                              </Link>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </nav>

          <div className={`flex items-center gap-[24px] border-l pl-[24px] max-[640px]:gap-[12px] max-[640px]:pl-[12px] transition-colors ${isLight ? "border-gray-200" : "border-gray-200/30"}`}>
            <div className="hidden items-center gap-2.5 leading-none sm:flex">
              <img
                src="/images/shared/vietnam-flag.svg"
                className="w-7 h-5 rounded-sm object-cover shadow-sm"
                alt="Vietnam Flag"
              />
              <span className={`text-[12px] font-bold uppercase tracking-[0.5px] transition-colors ${isLight ? "text-gray-700" : "text-white"}`}>
                VND
              </span>
            </div>

            <Link
              href={isLoggedIn ? "/account" : "/login"}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                isLoggedIn
                  ? "bg-[#f2c94c] text-black shadow-[0_0_15px_rgba(242,201,76,0.4)]"
                  : isLight ? "bg-gray-100 text-gray-600 hover:bg-[#f2c94c] hover:text-black" : "bg-white/10 text-white hover:bg-[#f2c94c] hover:text-black"
              }`}
              aria-label="Tài khoản"
            >
              <User size={15} />
            </Link>

            <button
              ref={menuButtonRef}
              type="button"
              aria-expanded={isMenuOpen}
              aria-controls="mobile-navigation"
              aria-label="Mở menu di động" className={`mobile-menu-trigger flex h-11 w-11 items-center justify-center rounded-lg transition-colors xl:hidden ${isLight ? "text-gray-700 hover:bg-gray-100" : "text-white hover:bg-white/10"}`}
              onClick={() => setIsMenuOpen(true)}
            >
              <Menu size={24} />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Menu Sidebar */}
      <div
        inert={!isMenuOpen}
        className={`mobile-menu-layer fixed inset-0 z-[130] transition-all duration-300 motion-reduce:transition-none xl:hidden ${isMenuOpen ? "visible" : "invisible"}`}
      >
        <div
          className={`absolute inset-0 bg-black/50 transition-opacity duration-300 motion-reduce:transition-none ${isMenuOpen ? "opacity-100" : "opacity-0"}`}
          onClick={() => setIsMenuOpen(false)}
        />
        <div
          ref={mobileMenuRef}
          id="mobile-navigation"
          role="dialog"
          aria-modal="true"
          aria-label="Điều hướng"
          className={`absolute bottom-0 left-0 top-0 flex w-[min(340px,calc(100%-32px))] flex-col bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl transition-transform duration-300 motion-reduce:transition-none ${isMenuOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="p-6 border-b border-gray-100 flex items-center justify-between">
            <Link href="/" className="text-xl font-black italic text-blue-600">
              JourniTrip<span className="text-amber-400">.</span>
            </Link>
            <button
              type="button"
              aria-label="Đóng menu"
              onClick={() => setIsMenuOpen(false)}
              className="flex h-11 w-11 items-center justify-center text-gray-500 transition-colors hover:text-gray-900"
            >
              <X size={24} />
            </button>
          </div>

          <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4">
            <nav className="space-y-1">
              {navData.map((item) => (
                <div key={item.title} className="border-b border-gray-50 last:border-0">
                  {item.isMega ? (
                    <div>
                      <button
                        aria-expanded={expandedItems.includes(item.title)}
                        onClick={() => toggleExpand(item.title)}
                        className="w-full flex items-center justify-between p-4 text-sm font-bold uppercase tracking-wider text-gray-800"
                      >
                        <NavItemLabel item={item} />
                        <ChevronDown
                          size={18}
                          className={`transition-transform duration-300 ${expandedItems.includes(item.title) ? "rotate-180" : ""}`}
                        />
                      </button>

                      <div
                        inert={!expandedItems.includes(item.title)}
                        className={`overflow-hidden transition-all duration-300 ${expandedItems.includes(item.title) ? "max-h-[2000px] pb-4" : "max-h-0"}`}
                      >
                        <div className="px-4">
                          {isLoadingNav ? (
                            <div className="py-4 text-center text-xs text-gray-400">
                              Đang tải địa điểm...
                            </div>
                          ) : (
                            <>
                              <button
                                onClick={() => toggleExpand("trong-nuoc")}
                                className="w-full flex items-center justify-between py-3 text-xs font-bold text-blue-600"
                              >
                                <span className="flex items-center gap-2">
                                  <MapPin size={14} /> Trong nước
                                </span>
                                <ChevronDown
                                  size={14}
                                  className={
                                    expandedItems.includes("trong-nuoc")
                                      ? "rotate-180"
                                      : ""
                                  }
                                />
                              </button>
                              {expandedItems.includes("trong-nuoc") && (
                                <div className="pl-4 space-y-4 py-2">
                                  {navLocationData?.domestic.map((region) => (
                                    <div key={region.region}>
                                      <h5 className="text-[11px] font-bold uppercase text-gray-400 mb-2">
                                        {region.region}
                                      </h5>
                                      <div className="grid grid-cols-2 gap-2">
                                        {region.cities.map((city) => (
                                          <Link
                                            key={city.slug}
                                            href={`/tours?location=${city.slug}`}
                                            className="text-[12px] text-gray-600 py-1 font-medium"
                                            onClick={() => setIsMenuOpen(false)}
                                          >
                                            {city.name}
                                          </Link>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <button
                                onClick={() => toggleExpand("ngoai-nuoc")}
                                className="w-full flex items-center justify-between py-3 text-xs font-bold text-amber-500"
                              >
                                <span className="flex items-center gap-2">
                                  <Globe size={14} /> Ngoài nước
                                </span>
                                <ChevronDown
                                  size={14}
                                  className={
                                    expandedItems.includes("ngoai-nuoc")
                                      ? "rotate-180"
                                      : ""
                                  }
                                />
                              </button>
                              {expandedItems.includes("ngoai-nuoc") && (
                                <div className="pl-4 grid grid-cols-2 gap-2 py-2">
                                  {navLocationData?.international.map((country) => (
                                    <Link
                                      key={country.slug}
                                      href={`/tours?country=${country.slug}`}
                                      className="text-[12px] text-gray-600 py-1 font-bold"
                                      onClick={() => setIsMenuOpen(false)}
                                    >
                                      {country.name}
                                    </Link>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <Link
                      href={item.href}
                      className="block p-4 text-sm font-bold uppercase tracking-wider text-gray-800"
                      onClick={() => setIsMenuOpen(false)}
                    >
                      <NavItemLabel item={item} />
                    </Link>
                  )}
                </div>
              ))}
            </nav>
          </div>

          <div className="p-6 bg-gray-50 mt-auto">
            {isLoggedIn ? (
              <Link
                href="/account"
                className="flex items-center gap-3 p-3 bg-white rounded-xl shadow-sm border border-gray-100"
                onClick={() => setIsMenuOpen(false)}
              >
                <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold">
                  U
                </div>
                <div>
                  <div className="text-sm font-bold text-gray-900">Tài khoản</div>
                </div>
              </Link>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <Link
                  href="/login"
                  className="py-3 px-4 bg-gray-100 text-gray-700 text-center rounded-xl font-bold text-xs"
                  onClick={() => setIsMenuOpen(false)}
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="py-3 px-4 bg-blue-600 text-white text-center rounded-xl font-bold text-xs"
                  onClick={() => setIsMenuOpen(false)}
                >
                  Đăng ký
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
