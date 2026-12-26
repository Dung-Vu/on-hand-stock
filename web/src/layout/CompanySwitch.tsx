import type { CompanyKey } from '@shared/catalog';
import styles from './CompanySwitch.module.css';

const COMPANIES: readonly { key: CompanyKey; label: string }[] = [
  { key: 'bonario', label: 'Bonario' },
  { key: 'ordinaire', label: 'Ordinaire' },
];

export interface CompanySwitchProps {
  company: CompanyKey;
  onChange: (company: CompanyKey) => void;
}

export function CompanySwitch({ company, onChange }: CompanySwitchProps) {
  return (
    <div className={styles.group} role="group" aria-label="Chọn công ty">
      {COMPANIES.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-pressed={company === key}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
