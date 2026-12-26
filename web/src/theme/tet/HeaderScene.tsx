import { useEffect, useRef } from 'react';
import type { CompanyKey } from '@shared/catalog';
import daoGoc from './art/dao-goc.avif?no-inline';
import daoSauNho from './art/dao-sau-nho.avif';
import daoSau from './art/dao-sau.avif';
import daoTruocNho from './art/dao-truoc-nho.avif';
import daoTruoc from './art/dao-truoc.avif';
import maiGoc from './art/mai-goc.avif?no-inline';
import maiSauNho from './art/mai-sau-nho.avif';
import maiSau from './art/mai-sau.avif';
import maiTruocNho from './art/mai-truoc-nho.avif';
import maiTruoc from './art/mai-truoc.avif';
import { onTick } from './HeaderScene.ticker';
import styles from './HeaderScene.module.css';

const PHONE = '(max-width: 820px)';
// Ảnh rỗng: màn nhỏ không tải lớp mờ góc trái.
const NONE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const ART: Record<CompanyKey, Record<'front' | 'back' | 'corner', readonly [string, string]>> = {
  bonario: {
    front: [maiTruoc, maiTruocNho],
    back: [maiSau, maiSauNho],
    corner: [maiGoc, NONE],
  },
  ordinaire: {
    front: [daoTruoc, daoTruocNho],
    back: [daoSau, daoSauNho],
    corner: [daoGoc, NONE],
  },
};

const LAYERS = ['corner', 'back', 'front'] as const;
const FULL_TURN = Math.PI * 2;

/** Lớp trang trí của header: nền màu công ty, cành hoa hai lớp đung đưa lệch nhịp. */
export function HeaderScene({ company }: { company: CompanyKey }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const [back, front] = [styles.back, styles.front].map((name) =>
      ref.current?.querySelector<HTMLElement>(`.${name} img`),
    );
    if (!back || !front) return;
    return onTick(({ seconds, count }) => {
      // Cành nhích chưa tới 0,3 px mỗi nhịp nên chỉ cần cập nhật cách nhịp; cuộn khuất thì thôi.
      if (count % 2 || window.scrollY > 200) return;
      const sway = Math.sin((seconds / 7.5) * FULL_TURN) * 0.5 + Math.sin((seconds / 3.1) * FULL_TURN) * 0.07;
      const far = Math.sin((seconds / 9) * FULL_TURN + 2);
      front.style.transform = `rotate(${sway.toFixed(3)}deg)`;
      back.style.transform = `translateX(${(far * 3).toFixed(2)}px) rotate(${(far * -0.4).toFixed(3)}deg)`;
    });
  }, [company]);

  return (
    <div ref={ref} className={styles.scene} data-company={company} aria-hidden="true">
      {LAYERS.map((layer) => (
        <picture key={`${company}-${layer}`} className={styles[layer]}>
          <source media={PHONE} srcSet={ART[company][layer][1]} />
          <img src={ART[company][layer][0]} alt="" draggable={false} decoding="async" />
        </picture>
      ))}
    </div>
  );
}
