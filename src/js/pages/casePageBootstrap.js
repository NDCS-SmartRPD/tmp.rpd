import { VIEWER_SNAPSHOTS } from '../shared/diagnosticSnapshots.js';
import { authorizeCasePage } from '../shared/caseAccess.js';
import { getAppBasePath } from '../shared/pageContext.js';
let diagnostic = false;
const viewer = location.pathname.endsWith('/ThreeDViewer.html');
if (viewer && new URLSearchParams(location.search).has('diagnostic')) {
  const {
    installNetworkDiagnosticsBridge
  } = await import('./networkDiagnosticsBridge.js');
  diagnostic = installNetworkDiagnosticsBridge();
}
const caseAccess = await authorizeCasePage(viewer);
if (!caseAccess) window.dispatchEvent(new Event('smartrpd:case-page-blocked'));
const variant = diagnostic ? new URLSearchParams(location.search).get('diagnosticVariant') : null;
const validVariant = !variant || Object.hasOwn(VIEWER_SNAPSHOTS, variant) && caseAccess?.principalType === 'user';
if (caseAccess && !validVariant) window.dispatchEvent(new Event('smartrpd:case-page-blocked'));
if (caseAccess && validVariant) {
  if (viewer) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = `${getAppBasePath()}/${variant ? VIEWER_SNAPSHOTS[variant].asset : "dist/bundle.js"}${diagnostic ? "?diagnostic=1" : ""}`;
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
