"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy";

export default function SignupPage() {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const domainError = searchParams.get("error") === "domain";
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [emailNoticeOptIn, setEmailNoticeOptIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleGoogleSignup() {
    if (!privacyAccepted || busy) return;
    setBusy(true); setError("");
    sessionStorage.setItem("snu-review-signup-consent", JSON.stringify({
      version: PRIVACY_POLICY_VERSION,
      privacyAccepted: true,
      emailNoticeOptIn,
    }));
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (authError) {
      sessionStorage.removeItem("snu-review-signup-consent");
      setError(authError.message || "구글 로그인을 시작하지 못했습니다.");
      setBusy(false);
    }
  }

  return (
    <div className="card max-w-md mx-auto text-center">
      <h1 className="text-lg font-bold mb-1">회원가입</h1>
      <p className="text-sm text-gray-500 mb-5">
        SNU 구글 계정(@snu.ac.kr)으로 가입해요. 버튼을 누르고 구글 인증을
        마치면, 이름·입학 연도(네 자리)·소속 반(일치단결반/나침반)을 입력하고 해당 반 관리자 승인을 기다리면 끝이에요.
      </p>

      <section className="mb-5 rounded-xl border border-gray-200 p-4 text-left">
        <h2 className="text-sm font-semibold">가입 정보 처리 동의</h2>
        <p className="mt-2 text-xs leading-5 text-gray-600">
          이메일(구글 계정), 이름, 입학 연도, 소속 반을 가입 신청·서울대 계정 및 소속 확인·회원 승인과 서비스 운영에 이용합니다. 회원 탈퇴 또는 삭제 요청을 처리할 때까지 보유하며, 법령상 보존 의무가 있으면 해당 기간 보관합니다. 동의를 거부할 수 있지만 가입과 서비스 이용은 할 수 없습니다. 처리자, 처리업체와 국외 처리에 관한 상세 내용은 <Link href="/privacy" className="underline">개인정보 처리방침</Link>에서 확인하세요.
        </p>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={privacyAccepted} onChange={e => setPrivacyAccepted(e.target.checked)} />
          <span><strong>[필수]</strong> 개인정보 수집·이용 및 서비스 운영을 위한 처리에 동의합니다.</span>
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={emailNoticeOptIn} onChange={e => setEmailNoticeOptIn(e.target.checked)} />
          <span><strong>[선택]</strong> 서비스 업데이트와 계정·보안 관련 안내를 이메일로 받겠습니다. Google 로그인/가입 과정에서 본인 확인을 위해 발송되는 인증 메일은 이 선택 동의와 별개입니다. 거부해도 가입과 서비스 이용에 불이익은 없습니다.</span>
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      </section>

      {domainError && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-4">
          학교 계정(@snu.ac.kr)으로만 가입이 가능해요.
        </p>
      )}

      <button
        type="button"
        onClick={handleGoogleSignup}
        disabled={!privacyAccepted || busy}
        className="btn btn-primary w-full"
      >
        {busy ? "구글 로그인으로 이동 중…" : "SNU 구글 계정으로 회원가입"}
      </button>

      <p className="text-sm text-gray-500 mt-4">
        이미 가입하셨나요?{" "}
        <Link href="/login" className="text-brand-600 font-medium">
          로그인
        </Link>
      </p>
    </div>
  );
}
