import { eventProps } from '@/modules/analytics/server';
import { SiteFrame, type SiteTracking } from '@/modules/site-shell';
import { StagingNotice } from './_components/staging-notice';

// The shell does not know what is measured: the route composes it with the events
const tracking: SiteTracking = {
  floating: eventProps('floating-whatsapp'),
  whatsapp: eventProps('footer-whatsapp'),
  email: eventProps('footer-email'),
  instagram: eventProps('footer-instagram'),
  blog: eventProps('footer-blog'),
};

// The footer is the same on every page, so the layout owns it; the header stays per page, because only the page knows its href and query
const SiteLayout = ({ children }: LayoutProps<'/[locale]'>) => (
  <SiteFrame tracking={tracking}>
    <StagingNotice />
    {children}
  </SiteFrame>
);

export default SiteLayout;
