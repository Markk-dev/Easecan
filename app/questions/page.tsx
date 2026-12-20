import type { Metadata } from 'next';
import { Faq } from '@/components/landing/Faq';
import { SitePage } from '@/components/landing/Site';

export const metadata: Metadata = { title: 'Questions', description: 'How Easecan links a phone to a laptop, how accurate it is, and what you need to start.' };

export default function Questions() {
  return (
    <SitePage intro="askIntro">
      <section className="wrap lp-faq" aria-labelledby="faq-h">
        <div className="faq-side">
          <h1 id="faq-h" className="lp-h2">Questions teachers ask</h1>
          <p>To see how it suits your class, grade one quiz with it. No account is needed.</p>
        </div>
        <Faq />
      </section>
    </SitePage>
  );
}
