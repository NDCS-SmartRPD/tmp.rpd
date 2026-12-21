import {isWorkflowAlert,visibleAlert,escapeAlertText} from '../src/js/shared/workflowAlert.js';
const alert={case_int_id:3723,alert_message:'SmartRPD: Association rejected; access removed. Case 3723. Review in SmartRPD.'};
test('addressed rejection alerts remain visible without case membership',()=>{
 expect(isWorkflowAlert(alert)).toBe(true);
 expect(visibleAlert(alert,new Set())).toBe(true);
 expect(visibleAlert({...alert,alert_message:'ordinary invitation'},new Set())).toBe(false);
 expect(isWorkflowAlert({...alert,case_int_id:9})).toBe(false);
});
test('workflow alert content is rendered as text',()=>{
 expect(escapeAlertText('<img src=x>&')).toBe('&lt;img src=x&gt;&amp;');
});
