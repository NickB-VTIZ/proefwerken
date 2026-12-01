import React from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../shared/ui.jsx';
import { fmtDate } from '../shared/format.js';

const SHORT = {
  Proefwerk: 'PW', Toets: 'T', Taak: 'TK', Examen: 'EX', 'Remediëring': 'REM', Verbetersleutel: 'VS',
  Beoordelingsrubric: 'RUB', Bijlage: 'BIJ', Praktijkopdracht: 'PR',
};

/** Compacte, rustige lijst: titel + één regel met vak · klassen · periode · schooljaar. */
export default function ResultList({ items, showAuthor = true }) {
  return (
    <ul className="rlist">
      {items.map((m) => (
        <li key={m.id}>
          <Link to={`/materiaal/${m.id}`} className={`rrow${m.status === 'gearchiveerd' ? ' archived' : ''}`}>
            <span className="ficon" aria-hidden="true">{SHORT[m.type] || <Icon name="file" />}</span>
            <span style={{ minWidth: 0 }}>
              <span className="rtitle" style={{ display: 'block' }}>
                {m.title}
                {m.isFavorite && <Icon name="star" filled className="icon" title="Favoriet" />}
              </span>
              <span className="rmeta" style={{ display: 'block' }}>
                <strong>{m.subject || 'geen vak'}</strong>
                {m.classes.length > 0 && <> · {m.classes.slice(0, 5).join(', ')}{m.classes.length > 5 ? ` +${m.classes.length - 5}` : ''}</>}
                {m.period && <> · {m.period}</>}
                {m.schoolYear && <> · {m.schoolYear}</>}
                {showAuthor && m.author && <> · {m.author}</>}
              </span>
            </span>
            <span className="rside">
              {m.status !== 'gepubliceerd' && <><StatusBadge status={m.status} /><br /></>}
              {m.activeUsers > 0 && <span className="inuse">{m.activeUsers} in gebruik{m.inUseByMe ? ' (ook jij)' : ''}<br /></span>}
              {fmtDate(m.updatedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
