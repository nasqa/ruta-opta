import { SiteFrame, SiteHeader } from '@/modules/site-shell';
import { StagingNotice } from './_components/staging-notice';
import './transitions.css';
import styles from './layout.module.css';

// The header, the page's single main landmark and the footer; each page renders its own article inside. SiteFrame is the page's curtain
// over the revealed footer
const BlogLayout = ({ children }: LayoutProps<'/[locale]/blog'>) => (
  <SiteFrame>
    <SiteHeader />
    <StagingNotice />
    <main className={styles.main}>{children}</main>
  </SiteFrame>
);

export default BlogLayout;
