async function runPdfOcr(pdf, onProgress) {
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: 'worker.min.js',
    corePath: 'tesseract-core-simd.wasm.js'
  });

  const ocrRows = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress('Running local OCR on page ' + i + ' of ' + pdf.numPages + '...');
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2.0 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvasContext: ctx, viewport: viewport }).promise;
      const result = await worker.recognize(canvas);

      result.data.lines.forEach(line => {
        const words = (line.words || []).filter(w => w.text && w.text.trim());
        if (!words.length) return;
        const cells = [];
        let curCell = words[0].text.trim();
        for (let w = 1; w < words.length; w++) {
          const gap = words[w].bbox.x0 - words[w - 1].bbox.x1;
          const charWidth = (words[w].bbox.x1 - words[w].bbox.x0) / Math.max(1, words[w].text.length);
          if (gap > Math.max(18, charWidth * 1.8)) {
            cells.push(curCell);
            curCell = words[w].text.trim();
          } else {
            curCell += ' ' + words[w].text.trim();
          }
        }
        cells.push(curCell);
        ocrRows.push(cells);
      });
      page.cleanup();
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    await worker.terminate();
  }

  return ocrRows;
}
