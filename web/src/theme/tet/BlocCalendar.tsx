import type { SeasonInfo } from './season';

export interface BlocCalendarProps {
  season: SeasonInfo;
}

export function BlocCalendar({ season }: BlocCalendarProps) {
  return (
    <div className="tet-bloc">
      <div className="tet-bloc-leaf" aria-hidden="true">
        <i className="tet-bloc-month">{season.monthLabel}</i>
        <b className="tet-bloc-day">{season.day}</b>
      </div>
      <p className="tet-bloc-text">
        <strong>{season.headline}</strong>
        {season.subtitle ? season.subtitle : null}
      </p>
    </div>
  );
}
