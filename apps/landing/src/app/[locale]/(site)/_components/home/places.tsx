import { useTranslations } from 'next-intl';
import { ArtImage } from '@/modules/site-shell';
import caldas from '../../_art/home-place-caldas.webp';
import choco from '../../_art/home-place-choco.webp';
import narino from '../../_art/home-place-narino.webp';
import quindio from '../../_art/home-place-quindio.webp';
import risaralda from '../../_art/home-place-risaralda.webp';
import valle from '../../_art/home-place-valle.webp';
import layout from './layout.module.css';
import styles from './places.module.css';

// The six prioritized territories: a name and its cut-paper piece each, with no status and no description. In the order the tests guard
const territories = [
  ['quindio', quindio],
  ['risaralda', risaralda],
  ['narino', narino],
  ['caldas', caldas],
  ['valle', valle],
  ['choco', choco],
] as const;

// "How we work" starts here (the header's link lands on this section), and the method follows it
export const Places = () => {
  const t = useTranslations('Prelaunch');

  return (
    <section id="how" className={`${layout.band} ${layout.canvas}`} aria-labelledby="places-title">
      <div className={layout.inner}>
        <div className={layout.head}>
          <h2 id="places-title" className="t-heading-lg">
            {t('places.title')}
          </h2>
        </div>
        <div role="group" aria-label={t('thesis.territoriesLabel')}>
          {/* list-style: none drops the list role in Safari */}
          <ul className={styles.grid} role="list">
            {territories.map(([territory, art]) => (
              <li key={territory} className={styles.place}>
                <ArtImage src={art} sizes="(min-width: 75em) 170px, (min-width: 48em) 30vw, 45vw" className={layout.piece} />
                <h3 className="t-heading-sm">{t(`thesis.territories.${territory}`)}</h3>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
