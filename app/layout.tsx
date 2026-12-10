import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: '공정한 퀴즈 대회',
};

// 화면 아래 커밋 번호 앞 7자리(로컬은 「local」)와 제출자. 모든 화면에 둠 〔2.6.9항〕 (PRD 10장, D-Q20)
// 증거 캡처마다 커밋 번호가 보여야 하므로 공통 레이아웃에 둠 〔3.3절 5번 나.〕
const BUILD_SHA = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || 'local';
const SUBMITTER = '1986 차혜진';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <main>{children}</main>
        <footer className="site-footer">
          <span data-testid="build-sha">{BUILD_SHA}</span>
          <span data-testid="submitter">{SUBMITTER}</span>
        </footer>
      </body>
    </html>
  );
}
