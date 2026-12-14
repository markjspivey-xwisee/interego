import { expect, test } from 'vitest';
import { askCourse } from '../src/course-ask.js';
const course = { courseId:'meridian-foxxi-interop-20261208-cobalt', title:'Synthetic Interop: Beacon Timing', scos: [
 {id:'practice-check',title:'Practice Check',body:'Practice Check uses the Amber beacon and an 11 second timer. This is fictional test data.'},
 {id:'launch-check',title:'Launch Check',body:'## Section 2: Launch Check\n\nLaunch Check uses the Cobalt beacon and a 37 second timer. This is fictional test data.'},
]};
const ask = (question:string, sectionId?:string) => askCourse({course,question,sources:null,href:id=>'/sco-'+id+'.html',...(sectionId ? {sectionId} : {})});
test('answers the exact named source, with source citation',()=>{
 const result=ask('What beacon and timer are specified in Launch Check?');
 expect(result.answer).toContain('Launch Check uses the Cobalt beacon and a 37 second timer.');
 expect(result.answer).not.toContain('Amber');
 expect(result.sections).toMatchObject([{id:'launch-check',href:'/sco-launch-check.html'}]);
});
test('uses selected section on follow-up, but a new explicit section wins',()=>{
 expect(ask('What beacon and timer are used there?','launch-check').answer).toContain('Cobalt beacon and a 37 second timer.');
 expect(ask('What beacon and timer are specified in Practice Check?','launch-check').answer).toContain('Amber beacon and an 11 second timer.');
});
test('does not invent missing facts or conflate multiple eligible passages',()=>{
 const unsupported=ask('What beacon calibration serial is specified in Launch Check?');
 expect(unsupported.answer).toContain('couldn’t verify');
 expect(unsupported.answer).not.toContain('Cobalt');
 const ambiguous=ask('What beacon and timer are used?');
 expect(ambiguous.answer).toContain('more than one matching passage');
 expect(ambiguous.answer).toContain('Cobalt');
 expect(ambiguous.answer).toContain('Amber');
});
