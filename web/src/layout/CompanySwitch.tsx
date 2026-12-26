import type { CompanyKey } from '@shared/catalog';
import { FlowerIcon } from '../theme/tet/Flower';
import styles from './CompanySwitch.module.css';

export interface CompanySwitchProps {
  company: CompanyKey;
  isTet: boolean;
  onChange: (company: CompanyKey) => void;
}

export function CompanySwitch({ company, isTet, onChange }: CompanySwitchProps) {
  const btnClass = isTet ? styles.button : `${styles.button} ${styles.buttonNoIcon}`;
  return (
    <div className={styles.group} role="group" aria-label="Chọn công ty">
      <button
        type="button"
        className={btnClass}
        aria-pressed={company === 'bonario'}
        onClick={() => onChange('bonario')}
      >
        {isTet ? <FlowerIcon kind="mai" /> : null}
        Bonario
      </button>
      <button
        type="button"
        className={btnClass}
        aria-pressed={company === 'ordinaire'}
        onClick={() => onChange('ordinaire')}
      >
        {isTet ? <FlowerIcon kind="dao" /> : null}
        Ordinaire
      </button>
    </div>
  );
}
