import { useState, useSyncExternalStore } from 'react';
import type { CompanyKey } from '@shared/catalog';
import dao424 from './art/dao-424-dam.svg';
import dao528 from './art/dao-528-dam.svg';
import mai424 from './art/mai-424-dam.svg';
import mai528 from './art/mai-528-dam.svg';
import { LatKnot } from './LatKnot';
import type { SeasonInfo } from './season';
import styles from './TetPanel.module.css';

type PanelSize = 424 | 528;

const BRANCHES: Record<CompanyKey, Record<PanelSize, string>> = {
  bonario: { 424: mai424, 528: mai528 },
  ordinaire: { 424: dao424, 528: dao528 },
};

const wideScreen = window.matchMedia('(min-width: 1664px)');
const laptopScreen = window.matchMedia('(min-width: 1360px)');

function subscribe(onChange: () => void): () => void {
  wideScreen.addEventListener('change', onChange);
  laptopScreen.addEventListener('change', onChange);
  return () => {
    wideScreen.removeEventListener('change', onChange);
    laptopScreen.removeEventListener('change', onChange);
  };
}

// Dưới 1360 không có ô tranh: không dựng thẻ ảnh thì trình duyệt mới chắc chắn không tải cành hoa.
function readPanelSize(): PanelSize | null {
  if (wideScreen.matches) return 528;
  return laptopScreen.matches ? 424 : null;
}

function PanelText({ season }: { season: SeasonInfo }) {
  if (season.kind === 'countdown') {
    return (
      <p className={styles.countdown}>
        <strong>{season.big}</strong> <Lines text={season.small} breakBefore="Tết" />
      </p>
    );
  }
  if (season.kind === 'greeting') {
    return (
      <p className={styles.words}>
        <strong className={styles.greeting}>
          <Lines text={season.big} breakBefore="năm mới" />
        </strong>
      </p>
    );
  }
  return (
    <p className={styles.words}>
      <strong>{season.big}</strong> <span>{season.small}</span>
    </p>
  );
}

function Lines({ text, breakBefore }: { text: string; breakBefore: string }) {
  const at = text.indexOf(breakBefore);
  if (at <= 0) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, at)}
      <br />
      {text.slice(at)}
    </span>
  );
}

export interface TetPanelProps {
  company: CompanyKey;
  season: SeasonInfo;
}

export function TetPanel({ company, season }: TetPanelProps) {
  const size = useSyncExternalStore(subscribe, readPanelSize);
  const [failedSrc, setFailedSrc] = useState('');

  if (!season.isTet || season.kind === 'none' || size === null) return null;
  const src = BRANCHES[company][size];

  return (
    <div className={styles.panel}>
      {failedSrc === src ? (
        <div className={styles.fallback}>
          <LatKnot company={company} />
        </div>
      ) : (
        // key theo src: đổi công ty thì bỏ hẳn thẻ cũ, không để cành cũ nằm lại lúc chờ cành mới.
        <img
          key={src}
          className={styles.branch}
          src={src}
          alt=""
          draggable={false}
          onError={() => setFailedSrc(src)}
        />
      )}
      <PanelText season={season} />
    </div>
  );
}
