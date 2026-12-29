import { hubPage, toolPage } from './kit/html'
import { site } from './catalog'
export const pages = () => [hubPage(site), ...site.tools.map((t) => toolPage(site, t))]
export { site }
