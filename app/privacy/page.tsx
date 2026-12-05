export const dynamic = "force-dynamic";

const sections = [
  {
    title: "1. 처리자와 연락처",
    body: <p>개인정보 처리자: 이산 · 문의 및 권리 행사: <a href="mailto:leeshan4312@snu.ac.kr">leeshan4312@snu.ac.kr</a></p>,
  },
  {
    title: "2. 수집하는 정보와 이용 목적",
    body: <ul className="list-disc pl-5 space-y-2">
      <li><strong>구글 계정 이메일</strong>: 서울대학교 계정 확인, 로그인·계정 관리, 가입 신청 결과 안내에 사용합니다. 선택 이메일 안내를 동의한 경우 서비스 업데이트 및 계정·보안 관련 안내에도 사용합니다.</li>
      <li><strong>이름·입학 연도(네 자리)·소속 반</strong>: 가입 신청, 회원 확인·승인, 소속별 권한 관리, 자료 작성자 표시에 사용합니다. 학번 전체는 받거나 저장하지 않습니다.</li>
      <li><strong>회원이 작성한 강의평·시험정보·자유게시판 글과 댓글</strong>: 아카이브와 게시판 제공, 신고 처리, 운영 및 자료 동기화에 사용합니다. 제출한 글은 승인 회원에게 공개될 수 있습니다.</li>
      <li><strong>서비스 이용 과정에서 생기는 정보</strong>: 인증 세션, 요청 시각, 접속·오류 기록은 로그인 유지, 보안, 장애 대응에 필요한 범위에서 처리됩니다.</li>
    </ul>,
  },
  {
    title: "3. 보유 기간과 삭제 요청",
    body: <div className="space-y-2">
      <p>가입 프로필 정보는 회원이 탈퇴 또는 삭제를 요청할 때까지 보유합니다. 요청은 위 문의 이메일로 접수하며, 확인 후 지체 없이 계정과 프로필 정보를 삭제합니다. 다른 법령에 따라 보존해야 하는 정보가 있으면 해당 정보만 법정 기간 동안 분리 보관합니다.</p>
      <p>회원이 작성한 자료는 회원 탈퇴 처리에 따라 사이트 DB에서 삭제되거나 작성자 연결이 해제될 수 있습니다. 구글 스프레드시트에 동기화된 복사본은 사이트 계정 삭제만으로 자동 삭제되지 않으므로, 삭제를 원하면 문의 이메일에 함께 요청해주세요. 운영자가 시트에서도 삭제합니다.</p>
      <p>이메일 공지 수신 설정은 언제든지 계정 설정에서 철회할 수 있습니다. 철회 이후 선택형 이메일 발송을 중단합니다. 법령상 또는 계정 보안을 위해 반드시 필요한 안내는 별도 근거가 있는 경우 전송될 수 있습니다.</p>
    </div>,
  },
  {
    title: "4. 처리 위탁 및 국외 처리",
    body: <div className="space-y-3">
      <p>서비스 제공에 필요한 아래 업체가 정보를 처리합니다. 전송은 HTTPS 등 암호화된 연결을 사용합니다. 선택 이메일 안내는 서비스 업데이트와 계정·보안 관련 안내를 말합니다. Google 로그인/가입 과정에서 본인 확인을 위해 Google 또는 인증 서비스가 발송하는 인증 메일은 이 선택 동의와 별개이며, 사이트의 선택 이메일 발송 목록에 포함되지 않습니다.</p>
      <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm">
        <thead><tr><th className="border p-2">업체·지역</th><th className="border p-2">목적 및 정보</th><th className="border p-2">보유·거부 영향</th></tr></thead>
        <tbody>
          <tr><td className="border p-2"><a href="https://supabase.com/legal/privacy" target="_blank" rel="noreferrer">Supabase Inc.</a><br/>대한민국 서울 리전(ap-northeast-2)</td><td className="border p-2">인증·DB 운영. 이메일, 프로필과 서비스 자료를 가입·이용 시 전송합니다.</td><td className="border p-2">계정/서비스 이용 기간과 업체 백업 정책에 따릅니다. 인증·DB 처리를 거부하면 서비스 가입이 불가능합니다.</td></tr>
          <tr><td className="border p-2"><a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noreferrer">Vercel Inc.</a><br/>미국 워싱턴 D.C. (iad1) 및 글로벌 엣지 네트워크</td><td className="border p-2">사이트 호스팅·서버 요청 처리. 인증 세션과 서버 요청에 필요한 회원·자료 정보가 함수 실행 중 처리됩니다.</td><td className="border p-2">무료 Hobby 플랜의 런타임 로그는 최대 1시간 및 최대 4,000행까지 보관됩니다. 서버 처리를 거부하면 사이트 이용이 불가능합니다.</td></tr>
          <tr><td className="border p-2"><a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google LLC</a><br/>미국 및 Google의 글로벌 처리 지역</td><td className="border p-2">구글 OAuth 인증(이메일) 및 시트 동기화(소속 반, 강의평·시험정보 본문과 강의·교수·학기 정보). 작성자 이름과 학번은 시트에 기록하지 않습니다. 로그인 때와 자료 동기화 때 전송됩니다.</td><td className="border p-2">OAuth 정보는 계정 유지 기간, 시트 복사본은 해당 작성자가 삭제를 요청할 때 운영자가 삭제합니다. 구글 인증·시트 동기화를 거부하면 현재 사이트의 가입·자료 동기화 기능을 이용할 수 없습니다.</td></tr>
        </tbody>
      </table></div>
      <p>Supabase의 기본 DB/Auth 리전은 운영자가 확인한 서울입니다. Vercel Functions는 미국 워싱턴 D.C.(iad1)에서 실행되는 것으로 안내하며, Vercel 설정에서 다른 단일 리전으로 바꾸면 이 방침도 갱신합니다. Google Sheets의 정확한 저장 위치는 연결된 계정 유형과 데이터 지역 설정에 따라 다르며, Google의 글로벌 처리 범위가 적용될 수 있습니다. 운영자는 계정 설정과 처리 국가가 바뀌면 이 방침을 갱신합니다.</p>
    </div>,
  },
  {
    title: "5. 동의 거부와 이용자 권리",
    body: <p>필수 개인정보 처리 동의를 거부하면 회원 가입을 진행할 수 없습니다. 이메일 공지 수신은 선택이며, 거부해도 서비스 이용에는 불이익이 없습니다. 이용자는 이메일로 자신의 정보 열람·정정·삭제·처리정지를 요청할 수 있습니다.</p>,
  },
];

export default function PrivacyPage() {
  return <article className="card mx-auto max-w-3xl space-y-6">
    <header><p className="eyebrow">개인정보 안내 · 2026년 11월 28일 시행</p><h1 className="text-2xl font-bold">개인정보 처리방침</h1><p className="mt-2 text-sm text-gray-500">버전 2026-11-28-v1</p></header>
    {sections.map(section => <section key={section.title} className="space-y-2 text-sm leading-6"><h2 className="text-base font-semibold">{section.title}</h2>{section.body}</section>)}
    <p className="border-t pt-4 text-xs text-gray-500">이 안내는 서비스의 현재 구성에 관한 공개 초안입니다. 운영자는 실제 Vercel Functions 지역, Google 계정의 데이터 지역 및 계약 조건을 확인하고, 바뀌면 방침·동의 버전을 갱신해야 합니다.</p>
  </article>;
}
