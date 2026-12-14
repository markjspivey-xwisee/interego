import { describe, expect, test } from 'vitest';
import { matchedMeridianPassage, publishedPassageLinks, safeMeridianPassageHref } from '../src/course-passage-links.js';
import { askCourse } from '../src/course-ask.js';

const courseId = 'test-foxxi-course';
const authoredBy = 'did:web:example.org:author';
const sectionId = 'launch-check';
const quote = 'Launch Check uses the Cobalt beacon and a 37 second timer.';
const href = 'https://meridian-learning-267175657593.us-east1.run.app/courses/test-meridian-course/modules/mod-evidence?section=launch-check&p=prose%3A0#section-launch-check';
const source = { courseId, authoredBy, sectionId, quote, href };
const links = publishedPassageLinks(JSON.stringify([source]));
const ask = (question: string, body = quote) => askCourse({
  course: { courseId, title: 'Course', scos: [{ id: sectionId, title: 'Launch Check', body }] },
  question, sources: null, href: () => '/foxxi/launch-check.html',
  meridianPassage: (scoId, evidence) => matchedMeridianPassage(links, courseId, authoredBy, scoId, evidence),
});

describe('published Meridian cross-citations', () => {
  test('keeps the Foxxi link and adds the matching exact signed-course citation', () => {
    const r = ask('What beacon and timer are used in Launch Check?');
    expect(r.answer).toContain(quote);
    expect(r.sections[0]).toMatchObject({ href: '/foxxi/launch-check.html', passageLinks: { meridian: href } });
  });
  test('does not offer a cross-link for unsupported or stale evidence', () => {
    expect(ask('What is the timer calibration serial in Launch Check?').sections[0]?.passageLinks).toBeUndefined();
    expect(ask('What beacon and timer are used in Launch Check?', quote.replace('37', '42')).sections[0]?.passageLinks).toBeUndefined();
    expect(matchedMeridianPassage(links, courseId, 'did:web:other.example:author', sectionId, quote)).toBeUndefined();
  });
  test('ignores ambiguous configuration and refuses non-passage URL shapes', () => {
    expect(matchedMeridianPassage([source, source], courseId, authoredBy, sectionId, quote)).toBeUndefined();
    expect(publishedPassageLinks('broken')).toEqual([]);
    for (const bad of [href.replace('.run.app','-other.run.app'), href.replace('https:', 'http:'),
      href.replace('/courses/','/redirect/'), href.replace('#section-launch-check','#section-other'),
      href.replace('&p=', '&token=fixture&p='), href.replace('//meridian-', '//name@meridian-')]) {
      expect(safeMeridianPassageHref(bad)).toBeUndefined();
    }
  });
});
