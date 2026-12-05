import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import LogoutButton from "./LogoutButton";
import ThemeSwitcher from "./ThemeSwitcher";

export const metadata: Metadata = {
  title: "정치외교학부 강의평 아카이브",
  description: "정치외교학부 강의평 · 기출문제 · 속기록 아카이브",
  icons: {
    icon: "/favicon.ico",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;

  return (
    <html lang="ko" data-ui-theme="modern" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: "(function(){try{document.documentElement.dataset.uiTheme=localStorage.getItem('snu-ui-theme')==='stardew'?'stardew':'modern'}catch(e){}})();" }} /></head>
      <body>
        <div className="pixel-world" aria-hidden="true"><i className="pixel-cloud cloud-one" /><i className="pixel-cloud cloud-two" /><i className="pixel-cloud cloud-three" /><div className="pixel-ground" /></div>
        <div className="site-sheet archive-site">
          <header className="site-header">
            <Link href="/" className="site-brand">
              <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" shapeRendering="crispEdges"><path d="M11 9h3v12h-3zM6 20h13v3H6z" fill="#9b6031"/><path d="M2 3h6v3h3v3H5V6H2zM16 2h6v6h-3v3h-6V8h3z" fill="#537e3e"/><path d="M4 4h3v2H4zM17 4h3v2h-3z" fill="#9aba60"/></svg></span>
              <span><span className="brand-name">정치외교학부 아카이브</span><span className="brand-caption">정치외교학부 · 강의평과 시험정보</span></span>
            </Link>
            <nav className="header-nav" aria-label="주 메뉴">
              {user ? (
                <>
                  <Link href="/community" className="nav-link">자유게시판</Link>
                  <Link href="/write" className="nav-link">강의평 쓰기</Link>
                  <Link href="/account" className="nav-link">내 소속/관리</Link>
                  <LogoutButton />
                </>
              ) : (
                <><Link href="/login" className="nav-link">로그인</Link><Link href="/signup" className="nav-link">가입 신청</Link></>
              )}
              <ThemeSwitcher />
            </nav>
          </header>
          <main className="site-main">{children}</main>
          <footer className="site-footer"><span>일치단결반 · 나침반 · 서울대학교 정치외교학부</span><span>함께 남기는 수업의 기록</span></footer>
        </div>
      </body>
    </html>
  );
}
