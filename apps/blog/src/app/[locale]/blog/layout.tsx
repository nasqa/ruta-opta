import { SiteHeader } from '@/modules/site-shell';
import styles from './layout.module.css';

// The header and the page's single main landmark; each page renders its own article inside
const BlogLayout = ({ children }: LayoutProps<'/[locale]/blog'>) => (
  <>
    <SiteHeader />
    <main className={styles.main}>{children}</main>
  </>
);

export default BlogLayout;
