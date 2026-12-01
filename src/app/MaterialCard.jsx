import React from 'react';
import { Link } from 'react-router-dom';
import { Icon, MetaBadges } from '../shared/ui.jsx';
import { fmtDate } from '../shared/format.js';

export default function MaterialCard({ m }) {
  return (
    <article className={`mcard${m.status === 'gearchiveerd' ? ' archived' : ''}`}>
      {m.isFavorite && (
        <span className="star"><Icon name="star" filled title="Favoriet" /></span>
      )}
      <h3 style={{ paddingRight: m.isFavorite ? 24 : 0 }}>
        <Link to={`/materiaal/${m.id}`}>{m.title}</Link>
      </h3>
      <MetaBadges m={m} showTags={3} />
      <div className="meta">
        <span title="Auteur"><Icon name="user" /> {m.author || 'onbekend'}</span>
        <span title="Leerkrachten die dit nog gebruiken">
          <Icon name="users" /> {m.activeUsers} in gebruik{m.inUseByMe ? ' (ook jij)' : ''}
        </span>
        <span title="Laatst gewijzigd"><Icon name="clock" /> {fmtDate(m.updatedAt)}</span>
      </div>
    </article>
  );
}
