import { authorizeCasePage } from '../shared/caseAccess.js';
import { getAppBasePath } from '../shared/pageContext.js';

const viewer = location.pathname.endsWith('/ThreeDViewer.html');
if (await authorizeCasePage(viewer)) {
  if (viewer) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = `${getAppBasePath()}/dist/bundle.js`;
      script.onload = resolve;
      script.onerror = reject;
      document.body.append(script);
    });
    await import('./viewerShell.js');
  } else {
    await import('../2D/2DAnnotation.js');
  }
  await import('./versionHistory.js');
  await import('./caseActivity.js');
}
