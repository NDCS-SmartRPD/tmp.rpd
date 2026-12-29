import { authorizeCasePage } from '../shared/caseAccess.js';
import { getAppBasePath } from '../shared/pageContext.js';

let diagnostic = false;
const viewer = location.pathname.endsWith('/ThreeDViewer.html');
if (viewer && new URLSearchParams(location.search).has('diagnostic')) {
  const { installNetworkDiagnosticsBridge } = await import('./networkDiagnosticsBridge.js');
  diagnostic = installNetworkDiagnosticsBridge();
}
const caseAccess = await authorizeCasePage(viewer);
if (!caseAccess) window.dispatchEvent(new Event('smartrpd:case-page-blocked'));
if (caseAccess) {
  if (viewer) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = `${getAppBasePath()}/dist/bundle.js${diagnostic ? "?diagnostic=1" : ""}`;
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
