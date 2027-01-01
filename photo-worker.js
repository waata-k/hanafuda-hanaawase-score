// 読み取りは時間がかかるので、画面が固まらないよう別スレッドで行う
importScripts('recognize.js' + self.location.search, 'templates.js' + self.location.search);
const R = self.HanafudaPhoto;
const base = Object.entries(self.HanafudaTemplates).map(([id, b]) => ({ id: id.split('~')[0], rgb: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) }));
self.onmessage = ({ data: { key, job, image, learned, quad, id } }) => {
  try {
    const model = R.buildModel(base.concat(learned || []));
    const result = job === 'sample' ? R.makeSample(image, quad, id, model) : R.recognize(image, model);
    self.postMessage({ key, result });
  } catch (e) { self.postMessage({ key, error: String(e) }); }
};
