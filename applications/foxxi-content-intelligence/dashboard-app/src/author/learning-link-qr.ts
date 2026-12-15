import qrcode from 'qrcode-generator';
import { validatedLink, type PilotConfig, type PilotLink } from './learning-links-pilot.js';

// The canonical launch URL is the only payload. Never encode owner, learner or revision data.
export function learningLinkQr(config: PilotConfig, link: PilotLink) {
  const { href } = validatedLink(config, link);
  const qr = qrcode(0, 'M');
  qr.addData(href, 'Byte');
  qr.make();
  const modules = qr.getModuleCount();
  const quiet = 4;
  const size = modules + 2 * quiet;
  const cells: string[] = [];
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col)) cells.push('M' + (col + quiet) + ' ' + (row + quiet) + 'h1v1h-1z');
    }
  }
  return { size, path: cells.join('') };
}

export function learningLinkQrSvg({ size, path }: ReturnType<typeof learningLinkQr>) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + 8 * size + '" height="' + 8 * size +
    '" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges"><path fill="white" d="M0 0h' +
    size + 'v' + size + 'H0z"/><path fill="black" d="' + path + '"/></svg>';
}
