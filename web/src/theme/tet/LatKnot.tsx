import type { CompanyKey } from '@shared/catalog';
import latBonario from './art/lat-bon-dam.svg';
import latOrdinaire from './art/lat-ord-dam.svg';
import styles from './LatKnot.module.css';

const LAT: Record<CompanyKey, string> = { bonario: latBonario, ordinaire: latOrdinaire };

export interface LatKnotProps {
  company: CompanyKey;
}

export function LatKnot({ company }: LatKnotProps) {
  return <img className={styles.lat} src={LAT[company]} alt="" aria-hidden="true" draggable={false} />;
}
