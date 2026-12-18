// Use local, locked assets only. OCR is downloaded on explicit request.
const fs=require('node:fs');
const path=require('node:path');
const ocr='public/atlas/ocr';
fs.mkdirSync(ocr,{recursive:true});
for(const [file,target] of [
 ['tesseract.js/dist/worker.min.js','worker.min.js'],
 ['tesseract.js-core/tesseract-core-lstm.wasm.js','core.js'],
 ['@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz','fra.traineddata.gz'],
 ['tesseract.js-core/LICENSE','LICENSE.txt']
])fs.copyFileSync(path.join('node_modules',file),path.join(ocr,target));
